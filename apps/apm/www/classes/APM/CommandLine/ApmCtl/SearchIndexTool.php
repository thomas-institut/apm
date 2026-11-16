<?php

/*
 *  Copyright (C) 2019 Universität zu Köln
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General private License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU General private License for more details.
 *
 *  You should have received a copy of the GNU General private License
 *  along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

namespace APM\CommandLine\ApmCtl;

use APM\CollationTable\CollationTableManager;
use APM\CommandLine\CliToolBox;
use APM\CommandLine\MultiToolCli\MultiToolCliUtility;
use APM\EntitySystem\ApmEntitySystemInterface;
use APM\EntitySystem\Schema\Entity;
use APM\System\Document\DocumentManager;
use APM\System\Document\Exception\PageNotFoundException;
use APM\System\Search\IndexType;
use APM\System\Search\SearchIndexManager;
use APM\System\Transcription\TranscriptionManager;
use InvalidArgumentException;
use Psr\Log\LoggerInterface;


class SearchIndexTool implements MultiToolCliUtility
{

    const string CmdBuild = 'build';
    const string CmdUpdate = 'update';
    const string CmdRemoveItem = 'remove-item';
    const string CmdShowItem = 'show-item';
    const string CmdUpdateItem = 'update-item';
    const string CmdDumpTags = 'dump-tags';

    private IndexType $indexType;

    public function __construct(
        private readonly LoggerInterface          $logger,
        private readonly SearchIndexManager       $searchManager,
        private readonly TranscriptionManager     $transcriptionManager,
        private readonly ApmEntitySystemInterface $entitySystem,
        private readonly DocumentManager          $documentManager,
        private readonly CollationTableManager    $collationTableManager
    )
    {
    }

    private function getSearchManager(): SearchIndexManager
    {
        return $this->searchManager;
    }

    private function getTranscriptionManager(): TranscriptionManager
    {
        return $this->transcriptionManager;
    }

    private function getEntitySystem(): ApmEntitySystemInterface
    {
        return $this->entitySystem;
    }

    private function getIndexTypeFromString(string $indexTypeString): IndexType
    {
        $indexTypeString = strtolower($indexTypeString);
        return match ($indexTypeString) {
            'transcriptions', 'tx' => IndexType::Transcriptions,
            'editions', 'ed' => IndexType::Editions,
            'tags', 'tg' => IndexType::Tags,
            default => throw new InvalidArgumentException("Invalid index type string: $indexTypeString"),
        };
    }

    /**
     * Prints information about how to use the index manager command line tool. Use option -h in the command line to get the information.
     * @return void
     */
    private function printHelp(): void
    {
        print self::getUsage() . "\n";
    }


    /**
     * Builds the transcriptions or editions index in typesense after getting all relevant data from the sql database.
     * Deletes already existing transcriptions or editions index.
     *
     * @param IndexType $indexType
     * @return void
     */
    private function buildIndex(IndexType $indexType): void
    {
        $doIt = CliToolBox::userRespondsYes("Are you sure you want to rebuild the $indexType->name index? This will delete all existing data and will probably take a very long time. Type 'yes' to continue: ");
        if (!$doIt) {
            return;
        }

        print("Building index $indexType->name\n");
        $absStart = microtime(true);
        $searchManager = $this->getSearchManager();
        $searchManager->resetIndex($indexType);

        if ($indexType === IndexType::Tags && $searchManager instanceof \APM\System\Search\TypesenseSearchIndexManager) {
            $this->buildTagsIndex($searchManager, $absStart);
            return;
        }

        if ($indexType === IndexType::Transcriptions) {
            // get a list of all docIDs in the sql-database
            $docIds = $this->getEntitySystem()->getAllEntitiesForType(Entity::tDocument);

            $transcribedPageCount = $this->getTranscriptionManager()->getTranscribedPageCount();

            printf("There are %d documents in the system with %d transcribed pages in total\n", count($docIds), $transcribedPageCount);
        } else {
            $ctm = $this->collationTableManager;
            $tablesInfo = $ctm->getTablesInfo();

            $editionIds = [];

            foreach ($tablesInfo as $tableInfo) {
                if ($tableInfo->type === 'edition') {
                    $editionIds[] = $tableInfo->id;
                }
            }

            $this->logger->debug(sprintf("There are %d active tables in the system of which %d are editions",
                count($tablesInfo), count($editionIds)));
        }
        $result = $searchManager->updateIndex($this->indexType, -1);
        $elapsedTime = time() - $absStart;

        printf("Done in %.2f minutes, %.2f secs/update\n",
            $elapsedTime / 60, $result->updatesPerformed !== 0 ? $elapsedTime / $result->updatesPerformed : 0);

    }

    private function buildTagsIndex(\APM\System\Search\TypesenseSearchIndexManager $searchManager, float $absStart): void
    {
        print "Index: tags\n";
        $allTags = $searchManager->getAllExtractedTags();
        $totalTags = count($allTags);
        printf("Found %d tags to index\n\n", $totalTags);

        $indexedTags = 0;
        $failedTags = 0;
        $tagNumber = 0;
        foreach ($allTags as $tagInfo) {
            $tagNumber++;
            $tag = (string)$tagInfo['tag'];
            $lemmataCount = count($tagInfo['lemmata']);
            $done = $searchManager->updateTagInIndex($tag, 'en', $tagInfo['entity_ids'], $tagInfo['lemmata']);
            if ($done) {
                $indexedTags++;
            } else {
                $failedTags++;
            }

            printf(
                "[%d/%d] %s (%d %s)%s\n",
                $tagNumber,
                $totalTags,
                $this->formatTagForTerminal($tag),
                $lemmataCount,
                $lemmataCount === 1 ? 'lemma' : 'lemmata',
                $done ? '' : ' FAILED'
            );
        }

        $elapsedTime = time() - $absStart;
        printf(
            "\nDone: %d tags indexed, %d failed, 0 orphaned deleted in %.2f minutes\n",
            $indexedTags,
            $failedTags,
            $elapsedTime / 60
        );
    }

    private function formatTagForTerminal(string $tag): string
    {
        $tag = trim((string)preg_replace('/\s+/', ' ', $tag));
        if (strlen($tag) <= 80) {
            return $tag;
        }
        return substr($tag, 0, 77) . '...';
    }

    private function updateIndex(IndexType $indexType, int $limit): void
    {
        $absStart = microtime(true);
        $searchManager = $this->getSearchManager();


        if ($limit === 0) {
            print "Just checking for needed updates...\n";
        }
        $result = $searchManager->updateIndex($indexType, $limit);
        $elapsedTime = time() - $absStart;

        if ($limit === 0) {
            printf("%d updates are needed, no updates performed, %d deletions.\n", $result->updatesNeeded, $result->deletionsPerformed);
            printf("Done in %.2f minutes\n", $elapsedTime / 60);
            return;
        }
        if ($result->updatesNeeded === 0) {
            return;
        }

        printf("%d updates of %d done in %.2f minutes, %.2f secs/update\n", $result->updatesPerformed, $result->updatesNeeded,
            $elapsedTime / 60, $result->updatesPerformed !== 0 ? $elapsedTime / $result->updatesPerformed : 0);
    }


    public static function getName(): string
    {
        return 'index';
    }

    public static function getUsage(): string
    {
        return <<<END
Search index tool usage:
  build tx|ed|tg: completely re-builds the search indices
  update tx|ed|tg [<limit>]: updates the index, use <limit> to limit the number of updates, if not present or -1 all updates are done
  update-item ed <tableId> | tx <docId:page:col> | tx <pageId:col> | tg <tag>: updates a single item in the index
  remove-item ed <tableId>| tx <docId:page:col> | tx <pageId:col> | tg <tag>: removes a single item from the index
  show-item ed <tableId> | tx <docId:page:col> | tx <pageId:col> | tg <tag>: shows a single item from the index
  dump-tags: extracts and dumps all tag data that would be indexed on a build

  tx = transcriptions
  ed = editions
  tg = tags
END;
    }

    public static function getDescription(): string
    {
        return 'Search index related commands';
    }

    public function run(int $argc, array $argv): int
    {
        if (count($argv) < 2) {
            $this->printHelp();
            return 0;
        }

        $command = $argv[1];

        if ($command === self::CmdDumpTags) {
            $this->dumpExtractedTags();
            return 0;
        }

        if (count($argv) < 3) {
            $this->printHelp();
            return 0;
        }

        try {
            $this->indexType = $this->getIndexTypeFromString($argv[2]);
        } catch (InvalidArgumentException) {
            print ("Command not found. Please check the help via -h.\n");
            return 1;
        }

        switch ($command) {
//            case 'csvFromDocTitles':
//                $this->createCsvTablesFromDocTitles();
//                break;
//
//            case 'csvFromDare':
//                $this->createCsvTableWithInstitutionCodesAndNames();
//                break;
//
//            case 'cityNames':
//                $city = $this->getCityNamesByUNLocode($argv[3]);
//                print_r($city);
//                break;
//
//            case 'countryNames':
//                $country = $this->getCountryNamesByAlpha2($argv[3]);
//                print_r($country);
//                break;

            case self::CmdBuild:
                $this->buildIndex($this->indexType);
                break;

            case self::CmdUpdate:
                $limit = isset($argv[3]) ? intval($argv[3]) : -1;
                $this->updateIndex($this->indexType, $limit);
                break;

            case self::CmdUpdateItem:
                if (!isset($argv[3])) {
                    CliToolBox::printStdErr("Missing item identifier");
                    return 1;
                }
                if ($this->indexType === IndexType::Transcriptions) {
                    [$docId, $pageNumber, $column] = $this->getDocPageColumnFromArg($argv[3]);
                    if ($docId === null) {
                        CliToolBox::printStdErr("Invalid doc, page, column for update");
                        return 1;
                    }
                    $this->searchManager->updateTranscriptionInIndex($docId, $pageNumber, $column);
                } elseif ($this->indexType === IndexType::Tags) {
                    $this->updateTagItem($argv[3]);
                } else {
                    $this->logger->warning("Update item not implemented for index type {$this->indexType->name}");
                }
                break;

            case self::CmdShowItem:
                if (!isset($argv[3])) {
                    CliToolBox::printStdErr("Missing item identifier");
                    return 1;
                }
                if ($this->indexType === IndexType::Tags) {
                    $this->showTagItem($argv[3]);
                } else {
                    print "Not implemented yet\n";
                }
                break;

            case self::CmdRemoveItem:
                if (!isset($argv[3])) {
                    CliToolBox::printStdErr("Missing item identifier");
                    return 1;
                }
                if ($this->indexType === IndexType::Tags) {
                    $this->removeTagItem($argv[3]);
                } else {
                    print "Not implemented yet\n";
                }
                break;

            default:
                print("Command not found. \n");
                print self::getUsage() . "\n";
        }

        return 0;
    }

    private function updateTagItem(string $tag): void
    {
        $searchManager = $this->getTagSearchManager();
        if ($searchManager === null) {
            return;
        }

        $tagInfo = $searchManager->getExtractedTag($tag);
        if ($tagInfo === null) {
            printf("Tag '%s' not found in extracted tag data\n", $tag);
            return;
        }

        if ($searchManager->updateTagInIndex($tag, 'en', $tagInfo['entity_ids'], $tagInfo['lemmata'])) {
            printf("Updated tag '%s' (%d %s)\n", $tag, count($tagInfo['lemmata']), count($tagInfo['lemmata']) === 1 ? 'lemma' : 'lemmata');
            return;
        }

        printf("Failed to update tag '%s'\n", $tag);
    }

    private function removeTagItem(string $tag): void
    {
        $searchManager = $this->getTagSearchManager();
        if ($searchManager === null) {
            return;
        }

        if ($searchManager->deleteTagFromIndex($tag)) {
            printf("Removed tag '%s' from index\n", $tag);
            return;
        }

        printf("Tag '%s' not found in index\n", $tag);
    }

    private function showTagItem(string $tag): void
    {
        $searchManager = $this->getTagSearchManager();
        if ($searchManager === null) {
            return;
        }

        $tagInfo = $searchManager->getIndexedTag($tag);
        if ($tagInfo === null) {
            printf("Tag '%s' not found in index\n", $tag);
            return;
        }

        $this->printTagInfo($tag, $tagInfo);
    }

    private function getTagSearchManager(): ?\APM\System\Search\TypesenseSearchIndexManager
    {
        $searchManager = $this->getSearchManager();
        if (!$searchManager instanceof \APM\System\Search\TypesenseSearchIndexManager) {
            print "Error: Search index manager is not an instance of TypesenseSearchIndexManager\n";
            return null;
        }
        return $searchManager;
    }

    private function printTagInfo(string $tag, array $tagInfo): void
    {
        printf("Tag: '%s'\n", $tag);
        printf("  Entity IDs: [%s]\n", implode(', ', $tagInfo['entity_ids'] ?? []));
        $lemmata = $tagInfo['lemmata'] ?? [];
        printf("  Lemmata: %d\n", count($lemmata));
        foreach ($lemmata as $lemmaEntry) {
            $lemma = $lemmaEntry['lemma'] ?? ($lemmaEntry[0] ?? '');
            $tableId = $lemmaEntry['table_id'] ?? ($lemmaEntry[1] ?? 0);
            $chunkId = $lemmaEntry['chunk_id'] ?? ($lemmaEntry[2] ?? 0);
            $from = $lemmaEntry['from'] ?? ($lemmaEntry[3] ?? 0);
            $to = $lemmaEntry['to'] ?? ($lemmaEntry[4] ?? 0);
            printf("    - [Lemma: '%s', Table ID: %d, Chunk ID: %d, From: %d, To: %d]\n", $lemma, $tableId, $chunkId, $from, $to);
        }
    }

    /**
     * Returns the docId, pageId and column from the argument: docId:page:col or pageId:col
     *
     * If the parameter is not in the correct format, returns [null, null, null].
     *
     * @param string $arg
     * @return array<int|null>
     */
    private function getDocPageColumnFromArg(string $arg): array
    {
        $fields = explode(':', $arg);
        if (count($fields) === 2) {
            $pageId = intval($fields[0]);
            $column = intval($fields[1]);
            if ($column < 0) {
                return [null, null, null];
            }
            try {
                $pageInfo = $this->documentManager->getPageInfo($pageId);
            } catch (PageNotFoundException) {
                return [null, null, null];
            }
            return [$pageInfo->docId, $pageInfo->pageNumber, $column];
        }
        $docId = intval($fields[0]);
        $pageNumber = intval($fields[1]);
        $column = intval($fields[2]);
        if ($docId < 0 || $pageNumber < 0 || $column < 0) {
            return [null, null, null];
        }
        return [$docId, $pageNumber, $column];
    }

    private function dumpExtractedTags(): void
    {
        print "Extracting and dumping consolidated tag data from ap_ctables...\n";
        $searchManager = $this->getSearchManager();
        if (!$searchManager instanceof \APM\System\Search\TypesenseSearchIndexManager) {
            print "Error: Search index manager is not an instance of TypesenseSearchIndexManager\n";
            return;
        }

        $allTags = $searchManager->getAllExtractedTags();
        $totalTagsCount = 0;

        print "\nTag Index: 'tags'\n";
        print str_repeat("=", 80) . "\n";
        foreach ($allTags as $tag => $tagInfo) {
            $totalTagsCount++;
            printf("Tag: '%s'\n", $tag);
            printf("  Entity IDs: [%s]\n", implode(', ', $tagInfo['entity_ids']));
            print "  Lemmata:\n";
            foreach ($tagInfo['lemmata'] as $lemmaEntry) {
                $lemma = $lemmaEntry['lemma'] ?? ($lemmaEntry[0] ?? '');
                $tableId = $lemmaEntry['table_id'] ?? ($lemmaEntry[1] ?? 0);
                $chunkId = $lemmaEntry['chunk_id'] ?? ($lemmaEntry[2] ?? 0);
                $from = $lemmaEntry['from'] ?? ($lemmaEntry[3] ?? 0);
                $to = $lemmaEntry['to'] ?? ($lemmaEntry[4] ?? 0);
                printf("    - [Lemma: '%s', Table ID: %d, Chunk ID: %d, From: %d, To: %d]\n", $lemma, $tableId, $chunkId, $from, $to);
            }
            print "\n";
        }

        printf("\nExtraction finished. Total consolidated unique tags: %d\n", $totalTagsCount);
    }
}
