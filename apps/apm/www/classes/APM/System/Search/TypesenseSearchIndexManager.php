<?php

namespace APM\System\Search;

use APM\CollationTable\CollationTableManager;
use APM\EntitySystem\ApmEntitySystemInterface;
use APM\EntitySystem\Exception\EntityDoesNotExistException;
use APM\EntitySystem\Schema\Entity;
use APM\System\Cache\CacheKey;
use APM\System\Cache\SystemMainDataCache;
use APM\System\Document\DocumentManager;
use APM\System\Document\Exception\DocumentNotFoundException;
use APM\System\Document\Exception\PageNotFoundException;
use APM\System\Document\PageInfo;
use APM\System\LanguageManager;
use APM\System\Lemmatizer\LemmatizationResult;
use APM\System\Lemmatizer\LemmatizerInterface;
use APM\System\Search\Exception\SearchManagerException;
use APM\System\Transcription\ColumnElement\Element;
use APM\System\Transcription\ColumnVersionInfo;
use APM\System\Transcription\TranscriptionManager;
use APM\System\Transcription\TxText\Item;
use APM\System\Work\WorkManager;
use APM\System\Work\WorkNotFoundException;
use Http\Client\Exception;
use Psr\Log\LoggerAwareInterface;
use Psr\Log\LoggerAwareTrait;
use Psr\Log\LoggerInterface;
use ThomasInstitut\DataCache\CacheAware;
use ThomasInstitut\DataCache\ItemNotInCacheException;
use ThomasInstitut\DataCache\SimpleCacheAwareTrait;
use ThomasInstitut\DataTable\Exception\InvalidTimeStringException;
use Typesense\Client;
use Typesense\Exceptions\TypesenseClientError;

class TypesenseSearchIndexManager implements SearchIndexManager, LoggerAwareInterface, CacheAware
{

    use LoggerAwareTrait;
    use SimpleCacheAwareTrait;

    const string TranscriptionIndexPrefix = 'transcriptions';
    const string EditionIndexPrefix = 'editions';
    const string TagsIndexLanguage = 'en';
    private const string SystemTagPrefix = 'system:';


    const array LanguageCodes = ['ar', 'he', 'la'];
    const int ListTtl = 3 * 24 * 3600; // 3 days

    public function __construct(
        private readonly Client                   $typesenseClient,
        SystemMainDataCache                       $dataCache,
        LoggerInterface                           $logger,
        private readonly DocumentManager          $documentManager,
        private readonly TranscriptionManager     $transcriptionManager,
        private readonly ApmEntitySystemInterface $entitySystem,
        private readonly CollationTableManager    $collationTableManager,
        private readonly WorkManager              $workManager,
        private readonly LemmatizerInterface      $lemmatizer,
        private readonly LanguageManager          $languageManager,
    )
    {
        $this->logger = $logger;
        $this->setCache($dataCache);
    }

    private function getTypesenseClient(): Client
    {
        return $this->typesenseClient;
    }

    /**
     * @inheritDocdeleteTranscriptionFromIndex(docId: int, pageNumber: int, column: int, [timeFrom: null|string = null]): void
     */
    public function indexTranscription(PageInfo $pageInfo, int $col,
                                       string   $docTitle, string $transcriptionText, string $langCode,
                                       int      $transcriberId, string $timeFrom): void
    {
        $indexName = $this->getIndexName(IndexType::Transcriptions, $langCode);
        $cleanTranscriptionText = $this->encodeForLemmatization($transcriptionText);

        $lemmatizationResult = new LemmatizationResult();

        // tokenization and lemmatization
        if (strlen($cleanTranscriptionText) > 3) {
            $lemmatizationResult = $this->lemmatizer->lemmatize($cleanTranscriptionText, $langCode);
        } else {
            $this->logger->debug("Transcription is too short for lemmatization...");
        }

        try {
            $this->getTypesenseClient()->collections[$indexName]->documents->create([
                'title' => $docTitle,
                'page' => $pageInfo->pageNumber,
                'seq' => $pageInfo->sequence,
                'foliation' => $pageInfo->foliation,
                'column' => (string)$col,
                'pageID' => (string)$pageInfo->pageId,
                'docID' => $pageInfo->docId,
                'lang' => $langCode,
                'creator' => $transcriberId,
                'transcription_tokens' => $lemmatizationResult->tokens,
                'transcription_lemmata' => $lemmatizationResult->lemmata,
                'time_from' => $timeFrom
            ]);
            $transcriberName = '';
            try { $transcriberName = $this->entitySystem->getEntityName($transcriberId); } catch (\Throwable) {}
            $this->logger->debug("Indexed transcription in $indexName: Doc $pageInfo->docId ('$docTitle')" .
                ", page no. $pageInfo->pageNumber (seq $pageInfo->sequence, fol. '$pageInfo->foliation', id $pageInfo->pageId), col $col" .
                ", transcriber '$transcriberName' (#$transcriberId), lang '$langCode', timeFrom '$timeFrom'");
        } catch (Exception|TypesenseClientError $e) {
            $this->logger->error("Error creating transcription entry in index $indexName: " . $e->getMessage());
        }
    }

    private function encodeForLemmatization(string $text): string
    {

        $text_clean = str_replace("\n", " ", $text);
        $text_clean = str_replace(' ', ' ', $text_clean);
        $text_clean = str_replace(' ', ' ', $text_clean);
        return str_replace('- ', '', $text_clean);
    }

    /**
     * @inheritDoc
     */
    public function indexEdition(int $tableId, string $chunk, string $title, string $langCode, string $editionText, int $editorId, string $timeFrom): void
    {
        $indexName = $this->getIndexName(IndexType::Editions, $langCode);

        // encode text for avoiding errors in exec shell command because of characters like "(", ")" or " "
        $cleanText = $this->encodeForLemmatization($editionText);

        // tokenization and lemmatization
        // test existence of text and tokenize/lemmatize existing texts
        $lemmatizationResult = new LemmatizationResult();
        if (strlen($cleanText) > 3) {
            $lemmatizationResult = $this->lemmatizer->lemmatize($cleanText, $langCode);
        } else {
            $this->logger->debug("Text is too short for lemmatization...");
        }


        try {
            $this->getTypesenseClient()->collections[$indexName]->documents->create([
                'table_id' => (string)$tableId,
                'chunk' => (int)$chunk,
                'creator' => (string)$editorId,
                'title' => $title,
                'lang' => $langCode,
                'edition_tokens' => $lemmatizationResult->tokens,
                'edition_lemmata' => $lemmatizationResult->lemmata,
                'timeFrom' => $timeFrom
            ]);
        } catch (Exception|TypesenseClientError $e) {
            $message = "Error creating edition entry in index $indexName: " . $e->getMessage();
            $this->logger->error($message);
            throw new SearchManagerException($message);
        }
        $editorName = '';
        try { $editorName = $this->entitySystem->getEntityName($editorId); } catch (\Throwable) {}
        $this->logger->info("Edition $tableId ('$title' by $editorName #$editorId) created in index $indexName");
    }

    /**
     * @inheritDoc
     */
    public function getTranscriberNames(): array
    {
        return $this->getCachedList(CacheKey::ApiSearchTranscribers, 'transcribers');
    }

    private function getCachedList(string $cacheKey, string $queryKey): array
    {
        try {
            $values = unserialize($this->getDataCache()->get($cacheKey));
            $isPersonList = $queryKey === 'transcribers' || $queryKey === 'editors';
            $hasPersonPairs = is_array($values) && array_is_list($values) && array_reduce(
                $values,
                static fn(bool $valid, mixed $value): bool => $valid && is_array($value)
                    && isset($value['id'], $value['name'])
                    && is_int($value['id'])
                    && is_string($value['name']),
                true
            );

            // Rebuild person lists that are empty or not in id/name format
            if ($isPersonList && (!$hasPersonPairs || $values === [])) {
                $values = $this->getListFromIndex($queryKey);
                if ($values !== []) {
                    $this->getDataCache()->set($cacheKey, serialize($values), self::ListTtl);
                }
            }
            return $values;
        } catch (ItemNotInCacheException) {
            // so, let's get it from the index
            $values = $this->getListFromIndex($queryKey);
            $isPersonList = $queryKey === 'transcribers' || $queryKey === 'editors';
            // Empty person lists are not cached
            if (!$isPersonList || $values !== []) {
                $this->getDataCache()->set($cacheKey, serialize($values), self::ListTtl);
            }
            return $values;
        }
    }

    private function getListFromIndex(string $queryKey): array
    {
        // Get names of target indices
        $isPersonList = ($queryKey === 'transcribers' || $queryKey === 'editors');
        if ($queryKey === 'transcriptions' || $queryKey === 'transcribers') {
            $index_names = ['transcriptions_la', 'transcriptions_ar', 'transcriptions_he'];
        } else {
            $index_names = ['editions_la', 'editions_ar', 'editions_he'];
        }

        // Get keys to query
        if ($isPersonList) {
            $queryKey = 'creator';
        } else {
            $queryKey = 'title';
        }

        // Array to return
        $values = [];

        // Make a match_all query

        foreach ($index_names as $index_name) {

            $query = ['hits' => [1]];
            $hits = [];
            $page = 1;

            // collect all documents from the index
            while (count($query['hits']) !== 0) {
                $searchParameters = [
                    'q' => '*',
                    'page' => $page,
                    'limit' => 250
                ];

                try {
                    $query = $this->getTypesenseClient()->collections[$index_name]->documents->search($searchParameters);
                } catch (Exception|TypesenseClientError $e) {
                    $this->logger->error("Search Exception: " . $e->getMessage(), ['index' => $index_name]);
                    return [];
                }

                foreach ($query['hits'] as $hit) {
                    $hits[] = $hit;
                }

                $page++;
            }

            // Append every value of the queried field to the $values-array, if not already done before (no duplicates)
            foreach ($hits as $hit) {
                $value = $hit['document'][$queryKey];
                if (in_array($value, $values) === false) {
                    $values[] = $value;
                }
            }
        }
        if (!$isPersonList) {
            return $values;
        }

        $pairs = [];
        foreach ($values as $id) {
            $tid = (int)$id;
            if ($tid <= 0) { continue; }
            try {
                $name = $this->entitySystem->getEntityName($tid);
                $pairs[] = ['id' => $tid, 'name' => $name];
            } catch (\Throwable $e) {
                $this->logger->warning('Could not resolve person name for ID from index', ['id' => $tid]);
            }
        }
        usort($pairs, function(array $a, array $b): int {
            $na = $a['name'] ?? '';
            $nb = $b['name'] ?? '';
            $cmp = strcmp($na, $nb);
            if ($cmp !== 0) return $cmp;
            return ($a['id'] <=> $b['id']);
        });
        return $pairs;
    }

    /**
     * @inheritDoc
     */
    public function getEditorNames(): array
    {
        return $this->getCachedList(CacheKey::ApiSearchEditors, 'editors');
    }

    /**
     * @inheritDoc
     */
    public function getTranscribedDocuments(): array
    {
        return $this->getCachedList(CacheKey::ApiSearchTranscriptions, 'transcriptions');
    }

    /**
     * @inheritDoc
     */
    public function getEditionTitles(): array
    {
        return $this->getCachedList(CacheKey::ApiSearchEditions, 'editions');
    }

    private function getIndexPrefix(IndexType $indexType): string
    {
        return match ($indexType) {
            IndexType::Transcriptions => self::TranscriptionIndexPrefix,
            IndexType::Editions => self::EditionIndexPrefix,
            IndexType::Tags => 'tags',
        };
    }

    private function getIndexName(IndexType $indexType, string $langCode): string
    {
        if ($indexType === IndexType::Tags) {
            return $this->getIndexPrefix($indexType);
        }
        if ($langCode === 'jrb') {
            $langCode = 'he';
        }
        return implode('_', [$this->getIndexPrefix($indexType), $langCode]);
    }

    private function getTranscriptionsIndexSchema(string $langCode): array
    {
        return [
            'name' => $this->getIndexName(IndexType::Transcriptions, $langCode),
            'fields' => [
                [
                    'name' => 'title',
                    'type' => 'string',
                    'sort' => true
                ],
                [
                    'name' => 'page',
                    'type' => 'int32',
                    'sort' => true
                ],
                [
                    'name' => 'seq',
                    'type' => 'int32',
                    'sort' => true
                ],
                [
                    'name' => 'docID',
                    'type' => 'int64',
                    'sort' => true
                ],
                [
                    'name' => 'foliation',
                    'type' => 'string',
                    'sort' => true
                ],
                [
                    'name' => 'pageID',
                    'type' => 'string',
                    'sort' => true
                ],
                [
                    'name' => 'column',
                    'type' => 'string',
                    'sort' => true
                ],
                [
                    'name' => 'transcription_tokens',
                    'type' => 'string[]',
                ],
                [
                    'name' => 'transcription_lemmata',
                    'type' => 'string[]',
                ],
                [
                    'name' => 'time_from',
                    'type' => 'string',
                    'sort' => true
                ],
                [
                    'name' => 'lang',
                    'type' => 'string',
                ],
                [
                    'name' => 'creator',
                    'type' => 'int64',
                    'sort' => true
                ]
            ],
            'default_sorting_field' => 'title'
        ];
    }

    private function getEditionsIndexSchema(string $langCode): array
    {
        return [
            'name' => $this->getIndexName(IndexType::Editions, $langCode),
            'fields' => [
                [
                    'name' => 'title',
                    'type' => 'string',
                    'sort' => true
                ],
                [
                    'name' => 'table_id',
                    'type' => 'string',
                    'sort' => true
                ],
                [
                    'name' => 'chunk',
                    'type' => 'int32',
                    'sort' => true
                ],
                [
                    'name' => 'edition_tokens',
                    'type' => 'string[]',
                ],
                [
                    'name' => 'edition_lemmata',
                    'type' => 'string[]',
                ],
                [
                    'name' => 'timeFrom',
                    'type' => 'string',
                    'sort' => true
                ],
                [
                    'name' => 'lang',
                    'type' => 'string',
                ],
                [
                    'name' => 'creator',
                    'type' => 'int64',
                    'sort' => true
                ]
            ],
        ];
    }

    private function getTagsIndexSchema(string $langCode): array
    {
        return [
            'name' => $this->getIndexName(IndexType::Tags, $langCode),
            'enable_nested_fields' => true,
            'fields' => [
                [
                    'name' => 'tag',
                    'type' => 'string',
                    'facet' => true,
                    'sort' => true,
                ],
                [
                    'name' => 'entity_ids',
                    'type' => 'int64[]',
                    'optional' => true,
                ],
                [
                    'name' => 'lemmata',
                    'type' => 'object[]',
                    'optional' => true,
                ],
            ],
            'default_sorting_field' => 'tag',
        ];
    }

    private function getIndexSchema(IndexType $indexType, string $langCode): array
    {
        return match ($indexType) {
            IndexType::Transcriptions => $this->getTranscriptionsIndexSchema($langCode),
            IndexType::Editions => $this->getEditionsIndexSchema($langCode),
            IndexType::Tags => $this->getTagsIndexSchema($langCode),
        };
    }


    /**
     * @throws Exception
     * @throws TypesenseClientError
     */
    public function resetIndex(IndexType $indexType): void
    {
        $client = $this->getTypesenseClient();

        foreach ($this->getIndexNamesToDelete($indexType) as $indexName) {
            if ($client->collections[$indexName]->exists()) {
                $client->collections[$indexName]->delete();
            }
        }

        foreach ($this->getIndexLanguages($indexType) as $langCode) {
            $indexName = $this->getIndexName($indexType, $langCode);
            $client->collections->create($this->getIndexSchema($indexType, $langCode));
            $this->logger->info("Typesense index '$indexName' created");
        }
    }

    /**
     * @inheritDoc
     * @throws SearchManagerException
     */
    public function deleteEditionFromIndex(int $tableId, ?string $timeFrom = null): void
    {
        $indexedDocuments = $this->findIndexedDocuments(IndexType::Editions, (string)$tableId);
        $this->deleteIndexedDocuments($indexedDocuments, $timeFrom, 'edition', (string)$tableId);
    }

    /**
     * @inheritDoc
     * @param int $tableId
     * @param bool $forceUpdate
     * @throws SearchManagerException
     * @throws WorkNotFoundException
     * @throws EntityDoesNotExistException
     */
    public function updateEditionInIndex(int $tableId, bool $forceUpdate = false): bool
    {
        $edition = $this->getEditionData($tableId);
        if ($edition === null) {
            return false;
        }

        $indexedDocuments = $this->findIndexedDocuments(IndexType::Editions, (string)$tableId);
        if (!$forceUpdate && $this->hasCurrentDocument($indexedDocuments, $edition['timeFrom'])) {
            return false;
        }

        $this->deleteIndexedDocuments($indexedDocuments, null, 'edition', (string)$tableId);
        $this->indexEdition(
            $tableId,
            (int)$edition['chunk'],
            $edition['title'],
            $edition['lang'],
            $edition['text'],
            $edition['editorId'],
            $edition['timeFrom']
        );
        return true;
    }

    /**
     * @inheritDoc
     * @param int $docId
     * @param int $pageNumber
     * @param int $column
     * @param string|null $timeFrom
     * @throws DocumentNotFoundException
     * @throws PageNotFoundException
     * @throws SearchManagerException
     */
    public function deleteTranscriptionFromIndex(int $docId, int $pageNumber, int $column, ?string $timeFrom = null): void
    {
        $pageId = $this->documentManager->getPageIdByDocPage($docId, $pageNumber);
        $indexedDocuments = $this->findIndexedDocuments(IndexType::Transcriptions, (string)$pageId, $column);
        $this->deleteIndexedDocuments($indexedDocuments, $timeFrom, 'transcription', "$docId:$pageNumber:$column");
    }

    /**
     * @inheritDoc
     * @param int $docId
     * @param int $pageNumber
     * @param int $column
     * @param bool $forceUpdate
     * @throws DocumentNotFoundException
     * @throws EntityDoesNotExistException
     * @throws InvalidTimeStringException
     * @throws PageNotFoundException
     * @throws SearchManagerException
     */
    public function updateTranscriptionInIndex(int $docId, int $pageNumber, int $column, bool $forceUpdate = false): bool
    {
        $pageId = $this->documentManager->getPageIdByDocPage($docId, $pageNumber);
        $transcription = $this->getTranscriptionData($pageId, $column);
        if ($transcription === null) {
            // no transcription, this means the page should not be indexed;
            // so, let's delete it from the index just to be sure
            $this->deleteTranscriptionFromIndex($docId, $pageNumber, $column);
            // but this is not an actual update, so return false
            return false;
        }

        $indexedDocuments = $this->findIndexedDocuments(IndexType::Transcriptions, (string)$pageId, $column);
        if (!$forceUpdate && $this->hasCurrentDocument($indexedDocuments, $transcription['timeFrom'])) {
            $this->logger->info("Transcription for $docId:$pageNumber:$column, page $pageId is up to date, no update needed");
            return false;
        }

        $this->deleteIndexedDocuments($indexedDocuments, null, 'transcription', "$docId:$pageNumber:$column");
        $this->indexTranscription(
            $transcription['pageInfo'],
            $column,
            $transcription['title'],
            $transcription['text'],
            $transcription['lang'],
            $transcription['transcriberId'],
            $transcription['timeFrom']
        );
        return true;
    }

    /**
     * @inheritDoc
     * @param IndexType $indexType
     * @param int $updateCountLimit
     * @return UpdateIndexResult
     * @throws DocumentNotFoundException
     * @throws EntityDoesNotExistException
     * @throws InvalidTimeStringException
     * @throws PageNotFoundException
     * @throws SearchManagerException
     * @throws WorkNotFoundException
     */
    public function updateIndex(IndexType $indexType, int $updateCountLimit = 0): UpdateIndexResult
    {
        if ($updateCountLimit < 0) {
            $this->logger->info("Updating $indexType->name search index, no limit, all updates will be performed");
            $updateCountLimit = PHP_INT_MAX;
        } else {
            $this->logger->info("Updating index for $indexType->name, no more than $updateCountLimit updates will be performed");
        }

        $updatesNeeded = 0;
        $updatesPerformed = 0;

        $itemsToUpdate = $this->getItemsToUpdate($indexType);

        $this->logger->debug("Found " . count($itemsToUpdate) . " potential items to update");

        $sourceItemKeys = $this->getSourceItemKeys($indexType, $itemsToUpdate);
        $orphanedDocuments = $this->getOrphanedIndexedDocuments($indexType, $sourceItemKeys);
        $deletionsPerformed = $updateCountLimit === 0 ? 0 : $this->deleteIndexedDocuments(
            $orphanedDocuments,
            null,
            $indexType === IndexType::Editions ? 'edition' : ($indexType === IndexType::Tags ? 'tags' : 'transcription'),
            'orphaned index entry'
        );

        foreach ($itemsToUpdate as $item) {
            if (!$this->itemNeedsUpdate($indexType, $item)) {
                continue;
            }

            $updatesNeeded++;
            if ($updatesPerformed >= $updateCountLimit) {
                continue;
            }

            if ($indexType === IndexType::Transcriptions) {
                $done = $this->updateTranscriptionInIndex($item['docId'], $item['page'], $item['column'], true);
            } elseif ($indexType === IndexType::Editions) {
                $done = $this->updateEditionInIndex($item['tableId'], true);
            } else {
                $done = $this->updateTagInIndex($item['tag'], $item['lang'], $item['entity_ids'], $item['lemmata']);
            }
            if ($done) {
                $updatesPerformed++;
            } else {
                $updatesNeeded--;
            }
        }
        if ($updatesNeeded === 0) {
            $this->logger->info("$indexType->name search index is up to date, no updates needed");
        }
        return new UpdateIndexResult($updatesNeeded, $updatesPerformed, $deletionsPerformed);
    }

    /**
     * @param array<int, array<string, mixed>> $items
     * @return array<string, true>
     */
    private function getSourceItemKeys(IndexType $indexType, array $items): array
    {
        $keys = [];
        foreach ($items as $item) {
            if ($indexType === IndexType::Tags) {
                $key = $this->getQualifiedTagName($item['tag']);
            } else {
                $key = ($indexType === IndexType::Editions)
                    ? (string)$item['tableId']
                    : $item['pageId'] . ':' . $item['column'];
            }
            $keys[$key] = true;
        }
        return $keys;
    }

    /**
     * @param array<string, true> $sourceItemKeys
     * @return array<int, array{index: string, document: array<string, mixed>}>
     * @throws SearchManagerException
     */
    private function getOrphanedIndexedDocuments(IndexType $indexType, array $sourceItemKeys): array
    {
        $orphanedDocuments = [];
        if ($indexType === IndexType::Tags) {
            $identityField = 'tag';
        } else {
            $identityField = ($indexType === IndexType::Editions) ? 'table_id' : 'pageID,column';
        }
        foreach ($this->getAllIndexedDocuments($indexType, $identityField) as $indexedDocument) {
            $document = $indexedDocument['document'];
            if ($indexType === IndexType::Tags) {
                $tagName = (string)($document['tag'] ?? '');
                if (str_starts_with($tagName, self::SystemTagPrefix)) {
                    $key = $tagName;
                } elseif (!str_contains($tagName, ':')) {
                    $key = $this->getSystemTagName($tagName);
                    if (isset($sourceItemKeys[$key])) {
                        continue;
                    }
                } elseif ($this->isUserTagName($tagName)) {
                    $key = $tagName;
                } else {
                    continue;
                }
            } else {
                $key = ($indexType === IndexType::Editions)
                    ? (string)($document['table_id'] ?? '')
                    : ($document['pageID'] ?? '') . ':' . ($document['column'] ?? '');
            }
            if (!isset($sourceItemKeys[$key])) {
                $orphanedDocuments[] = $indexedDocument;
            }
        }
        return $orphanedDocuments;
    }

    /**
     * @return array<int, array{index: string, document: array<string, mixed>}>
     * @throws SearchManagerException
     */
    private function getAllIndexedDocuments(IndexType $indexType, string $includeFields): array
    {
        $documents = [];
        if ($indexType === IndexType::Tags) {
            $query_by = 'tag';
        } elseif ($indexType === IndexType::Transcriptions) {
            $query_by = 'pageID';
        } else {
            $query_by = 'table_id';
        }
        $query = [
            'q' => '*',
            'query_by' => $query_by,
            'page' => 1,
            'limit' => 250,
            'include_fields' => $includeFields,
        ];

        foreach ($this->getIndexNames($indexType) as $indexName) {
            $page = 1;
            do {
                $query['page'] = $page;
                try {
                    $result = $this->getTypesenseClient()->collections[$indexName]->documents->search($query);
                    $hits = $result['hits'] ?? [];
                } catch (Exception|TypesenseClientError $e) {
                    if (strpos($e->getMessage(), 'Not found') !== false) {
                        $hits = [];
                        break;
                    }
                    $message = "Error searching index $indexName: " . $e->getMessage();
                    $this->logger->error($message);
                    throw new SearchManagerException($message, 0, $e);
                }
                foreach ($hits as $hit) {
                    if (isset($hit['document'])) {
                        $documents[] = ['index' => $indexName, 'document' => $hit['document']];
                    }
                }
                $page++;
            } while (count($hits) === 250);
        }

        return $documents;
    }

    /**
     * Returns all source items relevant to an index update.
     *
     * @param IndexType $indexType
     * @return array<int, array<string, mixed>>
     * @throws DocumentNotFoundException
     * @throws PageNotFoundException
     */
    private function getItemsToUpdate(IndexType $indexType): array
    {
        $items = [];
        if ($indexType === IndexType::Editions) {
            foreach ($this->collationTableManager->getTablesInfo() as $tableInfo) {
                if ($tableInfo->type !== 'edition') {
                    continue;
                }

                $items[] = ['tableId' => $tableInfo->id];
            }
            return $items;
        }

        if ($indexType === IndexType::Tags) {
            $allTags = $this->getAllExtractedTags();
            foreach ($allTags as $tagInfo) {
                $items[] = [
                    'tag' => $tagInfo['tag'],
                    'entity_ids' => $tagInfo['entity_ids'],
                    'lemmata' => $tagInfo['lemmata'],
                    'lang' => self::TagsIndexLanguage,
                ];
            }
            return $items;
        }

        foreach ($this->entitySystem->getAllEntitiesForType(Entity::tDocument) as $docId) {
            foreach ($this->transcriptionManager->getTranscribedPageListByDocId($docId) as $pageNumber) {
                $pageId = $this->documentManager->getPageIdByDocPage($docId, $pageNumber);
                $pageInfo = $this->documentManager->getPageInfo($pageId);
                for ($column = 1; $column <= $pageInfo->numCols; $column++) {
                    $items[] = [
                        'docId' => $docId,
                        'page' => $pageNumber,
                        'column' => $column,
                        'pageId' => $pageId,
                    ];
                }
            }
        }
        return $items;
    }

    /**
     * Determines whether a source item is absent or outdated in Typesense.
     *
     * @param IndexType $indexType
     * @param array<int, array<string, mixed>> $item
     * @return bool
     * @throws SearchManagerException|InvalidTimeStringException
     */
    private function itemNeedsUpdate(IndexType $indexType, array $item): bool
    {
        if ($indexType === IndexType::Tags) {
            $tagName = $item['tag'];
            $langCode = $item['lang'];
            $indexName = $this->getIndexName(IndexType::Tags, $langCode);

            $qualifiedTagName = $this->getQualifiedTagName($tagName);
            $docId = md5($qualifiedTagName);
            try {
                $indexedDoc = $this->getTypesenseClient()->collections[$indexName]->documents[$docId]->retrieve();
                $indexedDocuments = [['index' => $indexName, 'document' => $indexedDoc]];
            } catch (\Throwable $e) {
                return true;
            }

            if ($this->getLegacyTagDocument($tagName, $indexName) !== null) {
                return true;
            }

            if ($indexedDocuments === []) {
                return true;
            }

            $indexedDoc = $indexedDocuments[0]['document'];
            $sanitizeLemma = function($entry) {
                return [
                    'lemma' => (string)($entry['lemma'] ?? ($entry[0] ?? '')),
                    'table_id' => (string)($entry['table_id'] ?? ($entry[1] ?? '')),
                    'chunk_id' => (string)($entry['chunk_id'] ?? ($entry[2] ?? '')),
                    'from' => (string)($entry['from'] ?? ($entry[3] ?? '')),
                    'to' => (string)($entry['to'] ?? ($entry[4] ?? '')),
                ];
            };

            $indexedLemmata = array_map($sanitizeLemma, $indexedDoc['lemmata'] ?? []);
            $currentLemmata = array_map($sanitizeLemma, $item['lemmata']);

            if (count($indexedLemmata) !== count($currentLemmata)) {
                return true;
            }

            usort($indexedLemmata, function($a, $b) {
                if ($a['table_id'] !== $b['table_id']) return $a['table_id'] <=> $b['table_id'];
                if ($a['chunk_id'] !== $b['chunk_id']) return $a['chunk_id'] <=> $b['chunk_id'];
                if ($a['from'] !== $b['from']) return $a['from'] <=> $b['from'];
                return $a['to'] <=> $b['to'];
            });
            usort($currentLemmata, function($a, $b) {
                if ($a['table_id'] !== $b['table_id']) return $a['table_id'] <=> $b['table_id'];
                if ($a['chunk_id'] !== $b['chunk_id']) return $a['chunk_id'] <=> $b['chunk_id'];
                if ($a['from'] !== $b['from']) return $a['from'] <=> $b['from'];
                return $a['to'] <=> $b['to'];
            });

            return json_encode($indexedLemmata) !== json_encode($currentLemmata);
        }

        if ($indexType === IndexType::Editions) {
            $identifier = (string)$item['tableId'];
            $indexedDocuments = $this->findIndexedDocuments(
                IndexType::Editions,
                $identifier,
                null,
                'timeFrom,edition_tokens,edition_lemmata'
            );
            if ($indexedDocuments === []) {
                return true;
            }

            $timeFrom = $this->getEditionTimeFrom($item['tableId']);
            if ($timeFrom === null || !$this->hasCurrentDocument($indexedDocuments, $timeFrom)) {
                return true;
            }

            if (!$this->hasEmptyTokenData($indexedDocuments, 'edition_tokens', 'edition_lemmata')) {
                return false;
            }

            return $this->hasEmptyTokensForText($indexedDocuments, $this->getEditionText($item['tableId']), 'edition_tokens', 'edition_lemmata');
        }

        // IndexType::Transcriptions

        $indexedDocuments = $this->findIndexedDocuments(
            IndexType::Transcriptions,
            (string)$item['pageId'],
            $item['column'],
            'time_from,transcription_tokens,transcription_lemmata'
        );
        if ($indexedDocuments === []) {
            return true;
        }

        $timeFrom = $this->getTranscriptionTimeFrom($item['pageId'], $item['column']);
        if ($timeFrom === null || !$this->hasCurrentDocument($indexedDocuments, $timeFrom)) {
            return true;
        }

        if (!$this->hasEmptyTokenData($indexedDocuments, 'transcription_tokens', 'transcription_lemmata')) {
            return false;
        }

        return $this->hasEmptyTokensForText(
            $indexedDocuments,
            $this->getTranscriptionText($item['pageId'], $item['column']),
            'transcription_tokens',
            'transcription_lemmata'
        );
    }

    /**
     * Finds documents matching an index identity across all language collections.
     *
     * @param IndexType $indexType
     * @param string $identifier
     * @param int|null $column
     * @param string|null $includeFields
     * @return array<int, array{index: string, document: array<string, mixed>}>
     * @throws SearchManagerException
     */
    private function findIndexedDocuments(
        IndexType $indexType,
        string    $identifier,
        ?int      $column = null,
        ?string   $includeFields = null
    ): array
    {
        $documents = [];
        if ($indexType === IndexType::Tags) {
            $query_by = 'tag';
        } elseif ($indexType === IndexType::Transcriptions) {
            $query_by = 'pageID';
        } else {
            $query_by = 'table_id';
        }
        $query = [
            'q' => $identifier,
            'query_by' => $query_by,
            'prefix' => false,
            'num_typos' => 0,
        ];
        if ($indexType === IndexType::Transcriptions) {
            $query['filter_by'] = "column:=$column";
        }
        if ($includeFields !== null) {
            $query['include_fields'] = $includeFields;
            $query['limit'] = 1;
        }

        foreach ($this->getIndexNames($indexType) as $indexName) {
            try {
                $result = $this->getTypesenseClient()->collections[$indexName]->documents->search($query);
            } catch (Exception|TypesenseClientError $e) {
                if (strpos($e->getMessage(), 'Not found') !== false) {
                    continue;
                }
                $message = "Error searching index $indexName: " . $e->getMessage();
                $this->logger->error($message);
                throw new SearchManagerException($message, 0, $e);
            }

            foreach ($result['hits'] ?? [] as $hit) {
                if (isset($hit['document'])) {
                    $documents[] = ['index' => $indexName, 'document' => $hit['document']];
                }
            }
        }

        return $documents;
    }

    /**
     * Deletes matching Typesense documents, optionally restricted by time.
     *
     * @param array<int, array{index: string, document: array<string, mixed>}> $indexedDocuments
     * @param string|null $timeFrom
     * @param string $itemType
     * @param string $identifier
     * @return int Number of documents deleted.
     * @throws SearchManagerException
     */
    private function deleteIndexedDocuments(array $indexedDocuments, ?string $timeFrom, string $itemType, string $identifier): int
    {
        $deletionsPerformed = 0;
        foreach ($indexedDocuments as $indexedDocument) {
            $document = $indexedDocument['document'];
            if ($timeFrom !== null && ($document['time_from'] ?? $document['timeFrom'] ?? null) !== $timeFrom) {
                continue;
            }
            if (!isset($document['id'])) {
                continue;
            }

            try {
                $this->getTypesenseClient()->collections[$indexedDocument['index']]->documents[$document['id']]->delete();
                $deletionsPerformed++;
            } catch (Exception|TypesenseClientError $e) {
                $message = "Error deleting $itemType $identifier from index {$indexedDocument['index']}: " . $e->getMessage();
                $this->logger->error($message);
                throw new SearchManagerException($message, 0, $e);
            }
        }
        return $deletionsPerformed;
    }

    /**
     * Checks whether at least one indexed document has the requested version.
     *
     * @param array<int, array{index: string, document: array<string, mixed>}> $indexedDocuments
     */
    private function hasCurrentDocument(array $indexedDocuments, string $timeFrom): bool
    {
        foreach ($indexedDocuments as $indexedDocument) {
            $documentTime = $indexedDocument['document']['time_from'] ?? $indexedDocument['document']['timeFrom'] ?? null;
            if ($documentTime === $timeFrom) {
                return true;
            }
        }
        return false;
    }

    /**
     * Checks whether an indexed text has missing token or lemma data.
     *
     * @param array<int, array{index: string, document: array<string, mixed>}> $indexedDocuments
     */
    private function hasEmptyTokensForText(array $indexedDocuments, string $text, string $tokensKey, string $lemmataKey): bool
    {
        if (!$this->containsIndexableText($text)) {
            return false;
        }
        return $this->hasEmptyTokenData($indexedDocuments, $tokensKey, $lemmataKey);
    }

    /**
     * Checks whether at least one indexed document is missing token or lemma data.
     *
     * @param array<int, array{index: string, document: array<string, mixed>}> $indexedDocuments
     */
    private function hasEmptyTokenData(array $indexedDocuments, string $tokensKey, string $lemmataKey): bool
    {
        foreach ($indexedDocuments as $indexedDocument) {
            $document = $indexedDocument['document'];
            if (($document[$tokensKey] ?? []) === [] || ($document[$lemmataKey] ?? []) === []) {
                return true;
            }
        }
        return false;
    }

    /**
     * Returns true when text contains characters handled by the lemmatizer.
     */
    private function containsIndexableText(string $text): bool
    {
        return preg_match('/[a-z]/i', $text) === 1 ||
            preg_match('/\p{Hebrew}/u', $text) === 1 ||
            preg_match('/\p{Arabic}/u', $text) === 1;
    }

    /**
     * Gets the current edition version without loading the edition payload.
     *
     * @param int $tableId
     * @return string|null
     */
    private function getEditionTimeFrom(int $tableId): ?string
    {
        $versions = $this->collationTableManager->getCollationTableVersionManager()
            ->getCollationTableVersionInfo($tableId, 1);
        if ($versions === []) {
            return null;
        }

        return $versions[0]->timeFrom;
    }

    /**
     * Gets the current transcription version without loading the transcription payload.
     *
     * @param int $pageId
     * @param int $column
     * @return string|null
     */
    private function getTranscriptionTimeFrom(int $pageId, int $column): ?string
    {
        $versions = $this->transcriptionManager->getColumnVersionManager()
            ->getColumnVersionInfoByPageCol($pageId, $column, 1);
        if ($versions === []) {
            return null;
        }

        return $versions[0]->timeFrom;
    }

    /**
     * Gets only the edition text needed to detect missing index token data.
     *
     * @param int $tableId
     * @return string
     */
    private function getEditionText(int $tableId): string
    {
        $ctData = $this->collationTableManager->getCollationTableById($tableId);
        if (($ctData['type'] ?? null) !== 'edition' || ($ctData['archived'] ?? false)) {
            return '';
        }

        $tokens = $this->getEditionTokens($ctData);
        $text = '';
        foreach ($tokens as $token) {
            if (($token['tokenType'] ?? null) !== 'empty') {
                $text .= ' ' . ($token['text'] ?? '');
            }
        }

        return $text;
    }

    /**
     * Gets the edition witness tokens from collation table data.
     *
     * @param array<string, mixed> $ctData
     * @return array<int, array<string, mixed>>
     */
    private function getEditionTokens(array $ctData): array
    {
        $editionWitnessIndex = $ctData['editionWitnessIndex'] ?? ($ctData['witnessOrder'][0] ?? null);
        if (!is_int($editionWitnessIndex)) {
            return [];
        }

        $tokens = $ctData['witnesses'][$editionWitnessIndex]['tokens'] ?? [];
        return is_array($tokens) ? $tokens : [];
    }

    /**
     * Gets plain text from an inclusive token range in the edition witness.
     *
     * @param array<string, mixed> $ctData
     */
    private function getEditionTokenRangeText(array $ctData, int $from, int $to): string
    {
        if ($from < 0 || $to < $from) {
            return '';
        }

        $lemmaParts = [];
        foreach (array_slice($this->getEditionTokens($ctData), $from, $to - $from + 1) as $token) {
            if (($token['tokenType'] ?? null) === 'empty') {
                continue;
            }
            $text = trim((string)($token['text'] ?? ''));
            if ($text !== '') {
                $lemmaParts[] = $text;
            }
        }

        return implode(' ', $lemmaParts);
    }

    /**
     * Gets only the transcription text needed to detect missing index token data.
     *
     * @param int $pageId
     * @param int $column
     * @return string
     * @throws InvalidTimeStringException
     */
    private function getTranscriptionText(int $pageId, int $column): string
    {
        if ($this->getTranscriptionTimeFrom($pageId, $column) === null) {
            return '';
        }

        return $this->getPlainTextFromElements(
            $this->transcriptionManager->getColumnElementsBypageID($pageId, $column)
        );
    }

    /**
     * Returns the names of the language-specific collections for an index type.
     *
     * @return string[]
     */
    private function getIndexNames(IndexType $indexType): array
    {
        return array_map(
            fn(string $language): string => $this->getIndexName($indexType, $language),
            $this->getIndexLanguages($indexType)
        );
    }

    /**
     * Returns the language suffixes used for the collections of an index type.
     *
     * Tags are normalized English labels, independent from the language of the
     * collation table where they were added.
     *
     * @return string[]
     */
    private function getIndexLanguages(IndexType $indexType): array
    {
        if ($indexType === IndexType::Tags) {
            return [self::TagsIndexLanguage];
        }
        return self::LanguageCodes;
    }

    /**
     * Returns all collection names that may exist for an index type.
     *
     * @return string[]
     */
    private function getIndexNamesToDelete(IndexType $indexType): array
    {
        if ($indexType === IndexType::Tags) {
            $legacyNames = array_map(
                fn(string $language): string => $this->getIndexPrefix($indexType) . '_' . $language,
                array_values(array_unique(array_merge(self::LanguageCodes, [self::TagsIndexLanguage])))
            );
            return array_values(array_unique(array_merge($legacyNames, [$this->getIndexPrefix($indexType)])));
        }
        return $this->getIndexNames($indexType);
    }

    /**
     * Gets the current transcription data for a page column.
     *
     * @param int $pageId
     * @param int $column
     * @return array{pageInfo: PageInfo, title: string, text: string, lang: string, transcriberId: int, timeFrom: string}|null
     * @throws DocumentNotFoundException
     * @throws PageNotFoundException
     * @throws EntityDoesNotExistException
     * @throws InvalidTimeStringException
     */
    private function getTranscriptionData(int $pageId, int $column): ?array
    {

        $pageInfo = $this->documentManager->getPageInfo($pageId);
        $docInfo = $this->documentManager->getDocInfo($pageInfo->docId);
        $versions = $this->transcriptionManager->getColumnVersionManager()->getColumnVersionInfoByPageCol($pageId, $column);
        if ($versions === []) {
            return null;
        }

        /** @var ColumnVersionInfo $currentVersion */
        $currentVersion = end($versions);
        $elements = $this->transcriptionManager->getColumnElementsBypageID($pageId, $column);

        return [
            'pageInfo' => $pageInfo,
            'title' => $docInfo->title,
            'text' => $this->getPlainTextFromElements($elements),
            'lang' => $this->languageManager->getLanguageCode($pageInfo->lang),
            'transcriberId' => $currentVersion->authorTid,
            'timeFrom' => $currentVersion->timeFrom,
        ];
    }

    /**
     * Gets the current edition data for a collation table.
     *
     * @param int $tableId
     * @return array{editorId: int, text: string, title: string, chunk: int, lang: string, timeFrom: string}|null
     * @throws WorkNotFoundException
     * @throws EntityDoesNotExistException
     */
    private function getEditionData(int $tableId): ?array
    {
        $ctData = $this->collationTableManager->getCollationTableById($tableId);
        if (($ctData['type'] ?? null) !== 'edition' || ($ctData['archived'] ?? false)) {
            return null;
        }

        $tokens = $this->getEditionTokens($ctData);
        $versionInfo = $this->collationTableManager->getCollationTableVersionManager()->getCollationTableVersionInfo($tableId);
        $currentVersion = end($versionInfo);
        $editorId = $currentVersion->authorTid;

        $text = '';
        foreach ($tokens as $token) {
            if (($token['tokenType'] ?? null) !== 'empty') {
                $text .= ' ' . ($token['text'] ?? '');
            }
        }

        $chunkId = (string)$ctData['chunkId'];
        $chunkParts = explode('-', $chunkId, 2);
        $workId = $chunkParts[0];
        $chunk = $chunkParts[1] ?? '';

        return [
            'editorId' => $editorId,
            'text' => $text,
            'title' => $this->workManager->getWorkDataByDareId($workId)->title,
            'chunk' => (int)$chunk,
            'lang' => $ctData['lang'],
            'timeFrom' => $currentVersion->timeFrom,
        ];
    }

    /**
     * Converts column elements to the text indexed by Typesense.
     */
    private function getPlainTextFromElements(array $elements): string
    {
        $text = '';
        foreach ($elements as $element) {
            if ($element->type !== Element::LINE) {
                continue;
            }
            foreach ($element->items as $item) {
                switch ($item->type) {
                    case Item::TEXT:
                    case Item::HEADING:
                    case Item::RUBRIC:
                    case Item::BOLD_TEXT:
                    case Item::ITALIC:
                    case Item::MATH_TEXT:
                    case Item::GLIPH:
                    case Item::INITIAL:
                        $text .= $item->theText;
                        break;
                    case Item::NO_WORD_BREAK:
                        $text .= '-';
                        break;
                }
            }
            $text .= "\n";
        }
        return $text;
    }

    /**
     * @throws SearchManagerException
     */
    public function searchToken(IndexType $indexType, string $lang, string $token, bool $lemmatize, int $page, string $docTitle = '', int $creatorId = 0, int $pageSize = 100): SearchQueryResult
    {

        $indexName = $this->getIndexName($indexType, $lang);

        $this->logger->debug("Making typesense query", ['index' => $indexName, 'token' => $token, 'title' => $docTitle, 'creator' => $creatorId]);

        // Check "lemmatize" (boolean) and corpus to determine the target of the query
        if ($lemmatize) {
            if ($indexType === IndexType::Transcriptions) {
                $area_of_query = 'transcription_lemmata';
                $sortingSchema = "title:asc, seq:asc, column:asc";
            } else {
                $area_of_query = 'edition_lemmata';
                $sortingSchema = "title:asc, chunk:asc, table_id:asc";

            }
        } else {
            if ($indexType === IndexType::Transcriptions) {
                $area_of_query = 'transcription_tokens';
                $sortingSchema = "title:asc, seq:asc, column:asc";
            } else {
                $area_of_query = 'edition_tokens';
                $sortingSchema = "title:asc, chunk:asc, table_id:asc";
            }
        }


        $searchParameters = [
            'q' => $token,
            'query_by' => $area_of_query,
            'filter_by' => "lang:=$lang",
            "sort_by" => $sortingSchema,
            'num_typos' => 0,
            'prefix' => true,
            'infix' => 'off',
            'page' => $page,
            'limit' => $pageSize
        ];

        if ($creatorId > 0) {
            $searchParameters['filter_by'] .= " && creator:=$creatorId";
        }

        if ($docTitle !== '') {
            $searchParameters['filter_by'] = $searchParameters['filter_by'] . " && title:=$docTitle";
        }

        $queryFinished = true;

        $this->logger->debug("getting typesense matches page no. " . $page);


        $start = microtime(true);
        try {
            $query = $this->typesenseClient->collections[$indexName]->documents->search($searchParameters);
        } catch (Exception|TypesenseClientError $e) {
            $message = "Error searching index $indexName: " . $e->getMessage();
            $this->logger->error($message);
            throw new SearchManagerException($message, 0, $e);
        }
        $hits = $query['hits'];

        $this->logger->debug(sprintf("TS query with %d hits done in %.2f ms",
            count($query['hits']), 1000 * (microtime(true) - $start)));


        $this->logger->debug("got " . count($hits) . " matching items from typesense matches page no. " . $page);

        if (count($hits) !== 0) {
            $queryFinished = false;
        }

        return new SearchQueryResult($hits, $page, $queryFinished);
    }

    /**
     * @inheritDoc
     */
    public function deleteTagsFromIndex(int $tableId, array $tagsToKeep = []): void
    {
        $tagsToKeep = array_fill_keys(array_map($this->getQualifiedTagName(...), $tagsToKeep), true);
        $indexedDocuments = $this->getAllIndexedDocuments(IndexType::Tags, 'id,tag,entity_ids,lemmata');
        foreach ($indexedDocuments as $indexedDocument) {
            $doc = $indexedDocument['document'];
            $tagName = (string)($doc['tag'] ?? '');
            if (!$this->isSystemOrUserOrLegacyTag($tagName)) {
                continue;
            }
            $qualifiedTagName = $this->getQualifiedTagName($tagName);

            $lemmata = $doc['lemmata'] ?? [];
            $filteredLemmata = [];
            foreach ($lemmata as $lemmaEntry) {
                $entryTableId = (int)($lemmaEntry['table_id'] ?? ($lemmaEntry[1] ?? 0));
                if ($entryTableId !== $tableId) {
                    $filteredLemmata[] = $lemmaEntry;
                }
            }
            if (count($filteredLemmata) === count($lemmata)) {
                continue;
            }

            $entityIds = $doc['entity_ids'] ?? [];
            if (count($filteredLemmata) === 0
                && count($entityIds) === 0
                && !isset($tagsToKeep[$qualifiedTagName])) {
                try {
                    $this->getTypesenseClient()->collections[$indexedDocument['index']]->documents[$doc['id']]->delete();
                } catch (\Throwable $e) {
                    $message = "Error deleting tag {$doc['tag']} from index: " . $e->getMessage();
                    $this->logger->error($message);
                    throw new SearchManagerException($message, 0, $e);
                }
            } else {
                try {
                    $this->getTypesenseClient()->collections[$indexedDocument['index']]->documents[$doc['id']]->update([
                        'lemmata' => $filteredLemmata,
                    ]);
                } catch (\Throwable $e) {
                    $message = "Error updating tag {$doc['tag']} in index: " . $e->getMessage();
                    $this->logger->error($message);
                    throw new SearchManagerException($message, 0, $e);
                }
            }
        }
    }

    /**
     * @inheritDoc
     */
    public function updateTagsInIndex(int $tableId, bool $forceUpdate = false): bool
    {
        $ctData = $this->collationTableManager->getCollationTableById($tableId);
        if ($ctData === null) {
            return false;
        }

        // Extracting tags to be indexed
        $tagsData = $this->extractTagsForTable($tableId);

        // Group the new occurrences by tag name
        $groupedNewOccurrences = [];
        foreach ($tagsData as $data) {
            $chunkId = (int)($data['chunk_id'] ?? 0);
            $lemma = $data['lemma'];
            $from = $data['from'];
            $to = $data['to'];
            foreach ($data['tags'] as $tag) {
                $tag = trim($tag);
                if ($tag === '') {
                    continue;
                }
                if (!isset($groupedNewOccurrences[$tag])) {
                    $groupedNewOccurrences[$tag] = [];
                }
                $groupedNewOccurrences[$tag][] = [
                    'lemma' => $lemma,
                    'table_id' => $tableId,
                    'chunk_id' => $chunkId,
                    'from' => $from,
                    'to' => $to,
                    'title' => (string)($data['title'] ?? ''),
                    'apparatus_type' => (string)($data['apparatus_type'] ?? 'criticus'),
                ];
            }
        }

        // Deleting all existing tag occurrences for this table from the index first
        $this->deleteTagsFromIndex($tableId, array_keys($groupedNewOccurrences));
        if (count($groupedNewOccurrences) === 0) {
            return true;
        }

        $indexName = $this->getIndexName(IndexType::Tags, self::TagsIndexLanguage);

        foreach ($groupedNewOccurrences as $tag => $newLemmata) {
            $qualifiedTagName = $this->getQualifiedTagName($tag);
            $docId = md5($qualifiedTagName);
            try {
                // Try to retrieve the existing document
                $existingDoc = null;
                try {
                    $existingDoc = $this->getTypesenseClient()->collections[$indexName]->documents[$docId]->retrieve();
                } catch (\Throwable $e) {
                    // Document does not exist in this collection yet
                }
                $legacyDoc = $this->getLegacyTagDocument($tag, $indexName);
                $legacyLemmata = $legacyDoc['lemmata'] ?? [];
                $entityIds = array_values(array_unique(array_merge(
                    $existingDoc['entity_ids'] ?? [],
                    $legacyDoc['entity_ids'] ?? []
                )));

                if ($existingDoc !== null) {
                    $existingLemmata = $existingDoc['lemmata'] ?? [];
                    $mergedLemmata = array_merge($existingLemmata, $legacyLemmata, $newLemmata);
                    $this->getTypesenseClient()->collections[$indexName]->documents[$docId]->update([
                        'lemmata' => $mergedLemmata,
                        'entity_ids' => $entityIds,
                    ]);
                } else {
                    $this->getTypesenseClient()->collections[$indexName]->documents->create([
                        'id' => $docId,
                        'tag' => $qualifiedTagName,
                        'entity_ids' => $entityIds,
                        'lemmata' => array_merge($legacyLemmata, $newLemmata),
                    ]);
                }
                if ($legacyDoc !== null) {
                    $this->deleteLegacyTagDocument($tag, $indexName);
                }
            } catch (\Throwable $e) {
                $message = "Error indexing tag '$tag' in index $indexName: " . $e->getMessage();
                $this->logger->error($message);
                throw new SearchManagerException($message, 0, $e);
            }
        }

        return true;
    }

    /**
     * Deletes a single tag document from the tags index.
     *
     * @throws SearchManagerException
     */
    public function deleteTagFromIndex(string $tag): bool
    {
        $indexedTag = $this->getIndexedTag($tag);
        if ($indexedTag === null) {
            return false;
        }

        return $this->deleteIndexedDocuments(
            [
                [
                    'index' => $this->getIndexName(IndexType::Tags, self::TagsIndexLanguage),
                    'document' => $indexedTag,
                ],
            ],
            null,
            'tag',
            $tag
        ) > 0;
    }

    private function getSystemTagName(string $tag): string
    {
        return self::SystemTagPrefix . $tag;
    }

    private function getQualifiedTagName(string $tag): string
    {
        if (str_starts_with($tag, self::SystemTagPrefix) || $this->isUserTagName($tag)) {
            return $tag;
        }
        return $this->getSystemTagName($tag);
    }

    private function isUserTagName(string $tag): bool
    {
        return preg_match('/^[0-9]+:.+$/', $tag) === 1;
    }

    private function isSystemOrUserOrLegacyTag(string $tag): bool
    {
        return str_starts_with($tag, self::SystemTagPrefix)
            || $this->isUserTagName($tag)
            || !str_contains($tag, ':');
    }

    private function getLegacyTagDocument(string $tag, string $indexName): ?array
    {
        if (str_contains($tag, ':')) {
            return null;
        }

        try {
            return $this->getTypesenseClient()->collections[$indexName]->documents[md5($tag)]->retrieve();
        } catch (\Throwable) {
            return null;
        }
    }

    private function deleteLegacyTagDocument(string $tag, string $indexName): void
    {
        try {
            $this->getTypesenseClient()->collections[$indexName]->documents[md5($tag)]->delete();
        } catch (\Throwable $e) {
            $message = "Error deleting legacy tag '$tag' from index $indexName: " . $e->getMessage();
            $this->logger->error($message);
            throw new SearchManagerException($message, 0, $e);
        }
    }

    /**
     * Retrieves a single tag document from the tags index.
     */
    public function getIndexedTag(string $tag): ?array
    {
        $qualifiedTagName = str_contains($tag, ':') ? $tag : $this->getSystemTagName($tag);
        $docId = md5($qualifiedTagName);
        $indexName = $this->getIndexName(IndexType::Tags, self::TagsIndexLanguage);

        try {
            return $this->getTypesenseClient()->collections[$indexName]->documents[$docId]->retrieve();
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * @inheritDoc
     */
    public function getIndexedTags(string $tagPrefix): array
    {
        $indexName = $this->getIndexName(IndexType::Tags, self::TagsIndexLanguage);
        $tags = [];
        $page = 1;

        do {
            try {
                $result = $this->getTypesenseClient()->collections[$indexName]->documents->search([
                    'q' => '*',
                    'query_by' => 'tag',
                    'filter_by' => 'tag:=' . $tagPrefix . '*',
                    'max_filter_by_candidates' => 10000,
                    'page' => $page,
                    'per_page' => 250,
                    'include_fields' => 'tag,entity_ids,lemmata',
                ]);
            } catch (\Throwable $e) {
                $message = "Error searching index $indexName: " . $e->getMessage();
                $this->logger->error($message);
                throw new SearchManagerException($message, 0, $e);
            }

            $hits = $result['hits'] ?? [];
            foreach ($hits as $hit) {
                if (!isset($hit['document'])) {
                    continue;
                }

                $document = $hit['document'];
                $tagName = (string)($document['tag'] ?? '');
                if (!str_starts_with($tagName, $tagPrefix)) {
                    continue;
                }

                $tags[] = [
                    'tag' => $tagName,
                    'entity_ids' => $document['entity_ids'] ?? [],
                    'lemmata' => $document['lemmata'] ?? [],
                ];
            }
            $page++;
        } while (count($hits) === 250);

        return $tags;
    }

    /**
     * Gets one tag from the currently extracted source data.
     *
     * @return array{tag: string, entity_ids: int[], lemmata: array<int, array{lemma: string, table_id: int, chunk_id: int, from: int, to: int, title?: string, apparatus_type?: string}>}|null
     */
    public function getExtractedTag(string $tag): ?array
    {
        return $this->getAllExtractedTags()[$tag] ?? null;
    }

    /**
     * Updates one tag document from the currently extracted source data.
     */
    public function updateExtractedTagInIndex(string $tag): bool
    {
        $tagInfo = $this->getExtractedTag($tag);
        if ($tagInfo === null) {
            return false;
        }

        return $this->updateTagInIndex($tag, self::TagsIndexLanguage, $tagInfo['entity_ids'], $tagInfo['lemmata']);
    }

    /**
     * Updates a single tag in the search index with the provided language, entity IDs, and lemmata.
     *
     * @param string $tag
     * @param string $lang
     * @param array $entityIds
     * @param array $lemmata
     * @return bool
     */
    public function updateTagInIndex(string $tag, string $lang, array $entityIds, array $lemmata): bool
    {
        $qualifiedTagName = $this->getQualifiedTagName($tag);
        $docId = md5($qualifiedTagName);
        $indexName = $this->getIndexName(IndexType::Tags, $lang);

        try {
            // Check if document exists first
            $existingDoc = null;
            try {
                $existingDoc = $this->getTypesenseClient()->collections[$indexName]->documents[$docId]->retrieve();
            } catch (\Throwable $e) {
                // Not found
            }
            $legacyDoc = $this->getLegacyTagDocument($tag, $indexName);

            if ($existingDoc !== null) {
                $updateData = [
                    'lemmata' => $lemmata,
                ];
                if ($legacyDoc !== null) {
                    $updateData['entity_ids'] = array_values(array_unique(array_merge(
                        $existingDoc['entity_ids'] ?? [],
                        $legacyDoc['entity_ids'] ?? []
                    )));
                }
                $this->getTypesenseClient()->collections[$indexName]->documents[$docId]->update($updateData);
            } else {
                $this->getTypesenseClient()->collections[$indexName]->documents->create([
                    'id' => $docId,
                    'tag' => $qualifiedTagName,
                    'entity_ids' => array_values(array_unique(array_merge(
                        $legacyDoc['entity_ids'] ?? [],
                        $entityIds
                    ))),
                    'lemmata' => $lemmata,
                ]);
            }
            if ($legacyDoc !== null) {
                $this->deleteLegacyTagDocument($tag, $indexName);
            }
            return true;
        } catch (\Throwable $e) {
            $this->logger->error("Error indexing tag '$tag' in index $indexName: " . $e->getMessage());
            return false;
        }
    }

    /**
     * Extracts and aggregates tag data across all collation tables, grouped by tag name.
     *
     * @return array<string, array{tag: string, entity_ids: int[], lemmata: array<int, array{lemma: string, table_id: int, chunk_id: int, from: int, to: int, title?: string, apparatus_type?: string}>}>
     */
    public function getAllExtractedTags(): array
    {
        $allTags = [];
        foreach ($this->collationTableManager->getTablesInfo() as $tableInfo) {
            $ctData = $this->collationTableManager->getCollationTableById($tableInfo->id);
            if ($ctData === null || ($ctData['archived'] ?? false)) {
                continue;
            }

            $tagsData = $this->extractTagsForTable($tableInfo->id);
            foreach ($tagsData as $data) {
                $tableId = (int)$data['table_id'];
                $chunkId = (int)($data['chunk_id'] ?? 0);
                $lemma = $data['lemma'];
                $from = $data['from'];
                $to = $data['to'];

                foreach ($data['tags'] as $tag) {
                    $tag = trim($tag);
                    if ($tag === '') {
                        continue;
                    }
                    if (!isset($allTags[$tag])) {
                        $allTags[$tag] = [
                            'tag' => $tag,
                            'entity_ids' => [],
                            'lemmata' => [],
                        ];
                    }
                    $allTags[$tag]['lemmata'][] = [
                        'lemma' => $lemma,
                        'table_id' => $tableId,
                        'chunk_id' => $chunkId,
                        'from' => $from,
                        'to' => $to,
                        'title' => (string)($data['title'] ?? ''),
                        'apparatus_type' => (string)($data['apparatus_type'] ?? 'criticus'),
                    ];
                }
            }
        }
        return $allTags;
    }

    /**
     * Extracts tags and their corresponding entries for a collation table.
     *
     * @param int $tableId
     * @return array<int, array{table_id: string, from: int, to: int, lemma: string, tags: string[], apparatus_type: string, chunk_id: int, title: string}>
     */
    public function extractTagsForTable(int $tableId): array
    {
        $ctData = $this->collationTableManager->getCollationTableById($tableId);
        if ($ctData === null || ($ctData['archived'] ?? false)) {
            return [];
        }

        $results = [];
        $customApparatuses = $ctData['customApparatuses'] ?? [];
        if (!is_array($customApparatuses)) {
            return [];
        }

        $chunkIdStr = (string)($ctData['chunkId'] ?? '');
        $chunkParts = explode('-', $chunkIdStr, 2);
        $chunk = isset($chunkParts[1]) ? (int)$chunkParts[1] : 0;
        $title = trim((string)($ctData['title'] ?? ''));
        if ($title === '' && isset($chunkParts[0]) && $chunkParts[0] !== '') {
            try {
                $title = $this->workManager->getWorkDataByDareId($chunkParts[0])->title;
            } catch (WorkNotFoundException) {
            }
        }

        foreach ($customApparatuses as $apparatus) {
            $apparatusType = $apparatus['type'] ?? 'criticus';
            $entries = $apparatus['entries'] ?? [];
            if (!is_array($entries)) {
                continue;
            }

            foreach ($entries as $entry) {
                $tags = [];
                if (isset($entry['tags']) && is_array($entry['tags'])) {
                    foreach ($entry['tags'] as $tag) {
                        if (is_string($tag) && trim($tag) !== '') {
                            $tags[] = trim($tag);
                        }
                    }
                }

                $subEntries = $entry['subEntries'] ?? [];
                if (is_array($subEntries)) {
                    foreach ($subEntries as $subEntry) {
                        if (isset($subEntry['tags']) && is_array($subEntry['tags'])) {
                            foreach ($subEntry['tags'] as $tag) {
                                if (is_string($tag) && trim($tag) !== '') {
                                    $tags[] = trim($tag);
                                }
                            }
                        }
                    }
                }

                $tags = array_values(array_unique($tags));
                if (count($tags) > 0) {
                    $from = (int)($entry['from'] ?? -1);
                    $to = (int)($entry['to'] ?? -1);
                    $lemma = $this->convertCompactFmtTextToString($entry['lemma'] ?? '');
                    if ($lemma === '') {
                        $lemma = $this->getEditionTokenRangeText($ctData, $from, $to);
                    }
                    $results[] = [
                        'table_id' => (string)$tableId,
                        'from' => $from,
                        'to' => $to,
                        'lemma' => $lemma,
                        'tags' => $tags,
                        'apparatus_type' => $apparatusType,
                        'chunk_id' => $chunk,
                        'title' => $title,
                    ];
                }
            }
        }

        return $results;
    }

    /**
     * Converts a CompactFmtText value to a plain string.
     *
     * @param mixed $fmtText
     * @return string
     */
    private function convertCompactFmtTextToString(mixed $fmtText): string
    {
        if (is_string($fmtText)) {
            return $fmtText;
        }
        if (is_array($fmtText)) {
            if (isset($fmtText['text']) && (is_string($fmtText['text']) || is_numeric($fmtText['text']))) {
                return (string)$fmtText['text'];
            }

            foreach (['items', 'contents', 'children'] as $textItemsKey) {
                if (isset($fmtText[$textItemsKey]) && (is_array($fmtText[$textItemsKey]) || is_object($fmtText[$textItemsKey]))) {
                    return $this->convertCompactFmtTextToString($fmtText[$textItemsKey]);
                }
            }

            if (!array_is_list($fmtText)) {
                return '';
            }

            $result = '';
            foreach ($fmtText as $item) {
                if (is_string($item)) {
                    $result .= $item;
                } elseif (is_numeric($item)) {
                    $result .= (string)$item;
                } elseif (is_array($item) || is_object($item)) {
                    $result .= $this->convertCompactFmtTextToString($item);
                }
            }
            return trim($result);
        }
        if (is_object($fmtText)) {
            if (isset($fmtText->text) && (is_string($fmtText->text) || is_numeric($fmtText->text))) {
                return (string)$fmtText->text;
            }

            foreach (['items', 'contents', 'children'] as $textItemsKey) {
                if (isset($fmtText->$textItemsKey) && (is_array($fmtText->$textItemsKey) || is_object($fmtText->$textItemsKey))) {
                    return $this->convertCompactFmtTextToString($fmtText->$textItemsKey);
                }
            }

            return '';
        }
        return '';
    }
}
