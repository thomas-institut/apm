<?php

namespace APM\System\Search;

use APM\CollationTable\CollationTableManager;
use APM\CollationTable\CollationTableVersionInfo;
use APM\CollationTable\TableInfo;
use APM\EntitySystem\ApmEntitySystemInterface;
use APM\System\Cache\CacheKey;
use APM\System\Cache\SystemMainDataCache;
use APM\System\Document\DocumentManager;
use APM\System\LanguageManager;
use APM\System\Lemmatizer\LemmatizerInterface;
use APM\System\Search\Exception\SearchManagerException;
use APM\System\Transcription\TranscriptionManager;
use APM\System\Work\WorkData;
use APM\System\Work\WorkManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use ThomasInstitut\DataCache\ItemNotInCacheException;
use Typesense\Client;
use Typesense\Collection;
use Typesense\Collections;
use Typesense\Document;
use Typesense\Documents;

class TypesenseSearchIndexManagerTest extends TestCase
{

    public function testUpdateIndexReturnsZeroWhenThereAreNoSourceItems(): void
    {
        $manager = $this->createManager();

        $result = $manager->updateIndex(IndexType::Transcriptions);

        $this->assertSame(0, $result->updatesNeeded);
        $this->assertSame(0, $result->updatesPerformed);
        $this->assertSame(0, $result->deletionsPerformed);
    }

    public function testUpdateIndexHandlesEditionSourceItemsSeparately(): void
    {
        $manager = $this->createManager();

        $result = $manager->updateIndex(IndexType::Editions, 1);

        $this->assertSame(0, $result->updatesNeeded);
        $this->assertSame(0, $result->updatesPerformed);
        $this->assertSame(0, $result->deletionsPerformed);
    }

    public function testSearchTokenBuildsTranscriptionQuery(): void
    {
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->with($this->callback(function (array $query): bool {
                return ($query['q'] ?? null) === 'token' &&
                    ($query['query_by'] ?? null) === 'transcription_lemmata' &&
                    ($query['filter_by'] ?? null) === 'lang:=ar && creator:=123 && title:=Title' &&
                    ($query['sort_by'] ?? null) === 'title:asc, seq:asc, column:asc' &&
                    ($query['page'] ?? null) === 2 &&
                    ($query['limit'] ?? null) === 20;
            }))
            ->willReturn(['hits' => [['document' => ['id' => '1']]]]);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $result = $manager->searchToken(IndexType::Transcriptions, 'ar', 'token', true, 2, 'Title', 123, 20);

        $this->assertSame([['document' => ['id' => '1']]], $result->hits);
        $this->assertSame(2, $result->page);
        $this->assertFalse($result->queryFinished);
    }

    public function testSearchTokenOmitsCreatorFilterWithoutCreatorId(): void
    {
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->with($this->callback(function (array $query): bool {
                return ($query['filter_by'] ?? null) === 'lang:=la';
            }))
            ->willReturn(['hits' => []]);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $result = $manager->searchToken(IndexType::Editions, 'la', 'token', false, 1);

        $this->assertSame([], $result->hits);
    }

    public function testGetEditorNamesReturnsSortedUniqueIdNamePairsAndCachesThem(): void
    {
        $documents = $this->createStub(Documents::class);
        $documents->method('search')->willReturnOnConsecutiveCalls(
            ['hits' => [['document' => ['creator' => 2]], ['document' => ['creator' => 1]]]], // editions_la, page 1
            ['hits' => []],                                                                     // editions_la, page 2
            ['hits' => [['document' => ['creator' => 2]]]],                                     // editions_ar, page 1
            ['hits' => []],                                                                     // editions_ar, page 2
            ['hits' => []],                                                                     // editions_he, page 1
        );

        $entitySystem = $this->createStub(ApmEntitySystemInterface::class);
        $entitySystem->method('getEntityName')->willReturnMap([
            [1, 'Anna'],
            [2, 'Bert'],
        ]);

        $expected = [
            ['id' => 1, 'name' => 'Anna'],
            ['id' => 2, 'name' => 'Bert'],
        ];

        $cache = $this->createMock(SystemMainDataCache::class);
        $cache->method('get')->willThrowException(new ItemNotInCacheException());
        $cache->expects($this->once())
            ->method('set')
            ->with(CacheKey::ApiSearchEditors, serialize($expected), TypesenseSearchIndexManager::ListTtl);

        $manager = $this->createManager($this->createTypesenseClient($documents), null, $entitySystem, $cache);

        $this->assertSame($expected, $manager->getEditorNames());
    }

    public function testGetTranscriberNamesDoesNotCacheEmptyList(): void
    {
        $documents = $this->createStub(Documents::class);
        $documents->method('search')->willReturn(['hits' => []]);

        $cache = $this->createMock(SystemMainDataCache::class);
        $cache->method('get')->willThrowException(new ItemNotInCacheException());
        $cache->expects($this->never())->method('set');

        $manager = $this->createManager($this->createTypesenseClient($documents), null, null, $cache);

        $this->assertSame([], $manager->getTranscriberNames());
    }

    public function testGetEditorNamesRebuildsCachedListInOldNameFormat(): void
    {
        $documents = $this->createStub(Documents::class);
        $documents->method('search')->willReturnOnConsecutiveCalls(
            ['hits' => [['document' => ['creator' => 1]]]],
            ['hits' => []],
            ['hits' => []],
            ['hits' => []],
        );

        $entitySystem = $this->createStub(ApmEntitySystemInterface::class);
        $entitySystem->method('getEntityName')->willReturn('Anna');

        $cache = $this->createMock(SystemMainDataCache::class);
        $cache->method('get')->willReturn(serialize(['Anna']));
        $cache->expects($this->once())->method('set');

        $manager = $this->createManager($this->createTypesenseClient($documents), null, $entitySystem, $cache);

        $this->assertSame([['id' => 1, 'name' => 'Anna']], $manager->getEditorNames());
    }

    public function testUpdateIndexDeletesOrphanedEditionEntries(): void
    {
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->exactly(3))
            ->method('search')
            ->with($this->callback(function (array $query): bool {
                return ($query['q'] ?? null) === '*' &&
                    ($query['query_by'] ?? null) === 'table_id' &&
                    ($query['include_fields'] ?? null) === 'table_id';
            }))
            ->willReturnOnConsecutiveCalls(
                ['hits' => [['document' => ['id' => 'orphan', 'table_id' => '99']]]],
                ['hits' => []],
                ['hits' => []],
            );
        $indexedDocument = $this->createMock(Document::class);
        $indexedDocument->expects($this->once())->method('delete');
        $documents->method('offsetGet')->willReturn($indexedDocument);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $result = $manager->updateIndex(IndexType::Editions, -1);

        $this->assertSame(0, $result->updatesNeeded);
        $this->assertSame(0, $result->updatesPerformed);
        $this->assertSame(1, $result->deletionsPerformed);
    }

    public function testUpdateIndexDeletesOrphanedTranscriptionEntries(): void
    {
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->exactly(3))
            ->method('search')
            ->with($this->callback(function (array $query): bool {
                return ($query['q'] ?? null) === '*' &&
                    ($query['query_by'] ?? null) === 'pageID' &&
                    ($query['include_fields'] ?? null) === 'pageID,column';
            }))
            ->willReturnOnConsecutiveCalls(
                ['hits' => [['document' => ['id' => 'orphan', 'pageID' => '99', 'column' => '2']]]],
                ['hits' => []],
                ['hits' => []],
            );
        $indexedDocument = $this->createMock(Document::class);
        $indexedDocument->expects($this->once())->method('delete');
        $documents->method('offsetGet')->willReturn($indexedDocument);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $result = $manager->updateIndex(IndexType::Transcriptions, -1);

        $this->assertSame(0, $result->updatesNeeded);
        $this->assertSame(0, $result->updatesPerformed);
        $this->assertSame(1, $result->deletionsPerformed);
    }

    public function testUpdateIndexCountsOnePerformedTagUpdateAsOneNeededUpdate(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [
                [
                    'type' => 'criticus',
                    'entries' => [
                        [
                            'from' => 10,
                            'to' => 12,
                            'lemma' => 'test lemma',
                            'tags' => ['tag1'],
                        ],
                    ],
                ],
            ],
        ];

        $tableInfo = new TableInfo();
        $tableInfo->id = $tableId;

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getTablesInfo')
            ->willReturn([$tableInfo]);
        $collationTableManager->expects($this->exactly(2))
            ->method('getCollationTableById')
            ->with($tableId)
            ->willReturn($ctData);

        $qualifiedDocument = $this->createMock(Document::class);
        $qualifiedDocument->expects($this->exactly(2))
            ->method('retrieve')
            ->willThrowException(new \Exception('Not found'));
        $legacyDocument = $this->createMock(Document::class);
        $legacyDocument->expects($this->once())
            ->method('retrieve')
            ->willThrowException(new \Exception('Not found'));

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->with($this->callback(function (array $query): bool {
                return ($query['q'] ?? null) === '*' &&
                    ($query['query_by'] ?? null) === 'tag' &&
                    ($query['include_fields'] ?? null) === 'tag';
            }))
            ->willReturn(['hits' => []]);
        $documents->expects($this->exactly(3))
            ->method('offsetGet')
            ->willReturnMap([
                [md5('system:tag1'), $qualifiedDocument],
                [md5('tag1'), $legacyDocument],
            ]);
        $documents->expects($this->once())
            ->method('create')
            ->with([
                'id' => md5('system:tag1'),
                'tag' => 'system:tag1',
                'entity_ids' => [],
                'lemmata' => [
                    [
                        'lemma' => 'test lemma',
                        'table_id' => 42,
                        'chunk_id' => 5,
                        'from' => 10,
                        'to' => 12,
                        'title' => 'Edition title',
                        'apparatus_type' => 'criticus',
                    ],
                ],
            ]);

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $result = $manager->updateIndex(IndexType::Tags, -1);

        $this->assertSame(1, $result->updatesNeeded);
        $this->assertSame(1, $result->updatesPerformed);
        $this->assertSame(0, $result->deletionsPerformed);
    }

    public function testUpdateIndexDoesNotDeleteTagsFromOtherScopes(): void
    {
        $userTagName = '1669758108459:orphaned-user-tag';
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => [
                ['document' => [
                    'id' => md5('project:private-tag'),
                    'tag' => 'project:private-tag',
                ]],
                ['document' => [
                    'id' => md5($userTagName),
                    'tag' => $userTagName,
                ]],
            ]]);
        $userTagDocument = $this->createMock(Document::class);
        $userTagDocument->expects($this->once())->method('delete');
        $documents->expects($this->once())
            ->method('offsetGet')
            ->with(md5($userTagName))
            ->willReturn($userTagDocument);

        $collationTableManager = $this->createStub(CollationTableManager::class);
        $collationTableManager->method('getTablesInfo')->willReturn([]);
        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $result = $manager->updateIndex(IndexType::Tags, -1);

        $this->assertSame(1, $result->deletionsPerformed);
    }

    public function testUpdateIndexKeepsSystemAndUserTagsWithTheSameNameSeparate(): void
    {
        $tableId = 42;
        $userTag = '1669758108459:shared-tag';
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [[
                'type' => 'criticus',
                'entries' => [[
                    'from' => 10,
                    'to' => 12,
                    'lemma' => 'test lemma',
                    'tags' => ['shared-tag', $userTag],
                ]],
            ]],
        ];
        $tableInfo = new TableInfo();
        $tableInfo->id = $tableId;
        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getTablesInfo')
            ->willReturn([$tableInfo]);
        $collationTableManager->expects($this->exactly(2))
            ->method('getCollationTableById')
            ->with($tableId)
            ->willReturn($ctData);

        $notFoundDocument = $this->createStub(Document::class);
        $notFoundDocument->method('retrieve')->willThrowException(new \RuntimeException('Not found'));
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => []]);
        $requestedIds = [];
        $documents->expects($this->exactly(5))
            ->method('offsetGet')
            ->willReturnCallback(function (string $id) use (&$requestedIds, $notFoundDocument): Document {
                $requestedIds[] = $id;
                return $notFoundDocument;
            });
        $createdDocuments = [];
        $documents->expects($this->exactly(2))
            ->method('create')
            ->willReturnCallback(function (array $documentData) use (&$createdDocuments): array {
                $createdDocuments[] = $documentData;
                return [];
            });

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $result = $manager->updateIndex(IndexType::Tags, -1);

        $this->assertSame(2, $result->updatesNeeded);
        $this->assertSame(2, $result->updatesPerformed);
        $this->assertSame([
            md5('system:shared-tag'),
            md5('system:shared-tag'),
            md5('shared-tag'),
            md5($userTag),
            md5($userTag),
        ], $requestedIds);
        $this->assertSame(['system:shared-tag', $userTag], array_column($createdDocuments, 'tag'));
        $this->assertSame([md5('system:shared-tag'), md5($userTag)], array_column($createdDocuments, 'id'));
    }

    public function testUpdateIndexDoesNotLoadEditionDataWhenEntryIsMissingAndLimitIsZero(): void
    {
        $tableInfo = new TableInfo();
        $tableInfo->id = 42;
        $tableInfo->type = 'edition';

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getTablesInfo')
            ->willReturn([$tableInfo]);
        $collationTableManager->expects($this->never())->method('getCollationTableById');
        $collationTableManager->expects($this->never())->method('getCollationTableVersionManager');

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->exactly(6))
            ->method('search')
            ->with($this->callback(function (array $query): bool {
                return ($query['q'] ?? null) === '*' ||
                    (($query['limit'] ?? null) === 1 &&
                        ($query['include_fields'] ?? null) === 'timeFrom,edition_tokens,edition_lemmata');
            }))
            ->willReturn(['hits' => []]);

        $manager = $this->createManager(
            $this->createTypesenseClient($documents),
            $collationTableManager
        );

        $result = $manager->updateIndex(IndexType::Editions);

        $this->assertSame(1, $result->updatesNeeded);
        $this->assertSame(0, $result->updatesPerformed);
        $this->assertSame(0, $result->deletionsPerformed);
    }

    public function testUpdateIndexDoesNotLoadEditionDataWhenIndexedEntryIsCurrent(): void
    {
        $tableInfo = new TableInfo();
        $tableInfo->id = 42;
        $tableInfo->type = 'edition';

        $versionInfo = new CollationTableVersionInfo();
        $versionInfo->timeFrom = '2024-01-01 00:00:00';
        $versionManager = $this->createMock(\APM\CollationTable\CollationTableVersionManager::class);
        $versionManager->expects($this->once())
            ->method('getCollationTableVersionInfo')
            ->with(42, 1)
            ->willReturn([$versionInfo]);

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->method('getTablesInfo')->willReturn([$tableInfo]);
        $collationTableManager->expects($this->never())->method('getCollationTableById');
        $collationTableManager->method('getCollationTableVersionManager')->willReturn($versionManager);

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->exactly(6))
            ->method('search')
            ->with($this->callback(function (array $query): bool {
                return ($query['q'] ?? null) === '*' ||
                    (($query['limit'] ?? null) === 1 &&
                        ($query['include_fields'] ?? null) === 'timeFrom,edition_tokens,edition_lemmata');
            }))
            ->willReturn([
                'hits' => [[
                    'document' => [
                        'timeFrom' => '2024-01-01 00:00:00',
                        'edition_tokens' => ['token'],
                        'edition_lemmata' => ['lemma'],
                    ],
                ]],
            ]);

        $manager = $this->createManager(
            $this->createTypesenseClient($documents),
            $collationTableManager
        );

        $result = $manager->updateIndex(IndexType::Editions);

        $this->assertSame(0, $result->updatesNeeded);
        $this->assertSame(0, $result->updatesPerformed);
        $this->assertSame(0, $result->deletionsPerformed);
    }

    public function testTagsIndexNameHasNoLanguageSuffix(): void
    {
        $manager = $this->createManager();
        $getIndexName = new \ReflectionMethod(TypesenseSearchIndexManager::class, 'getIndexName');

        $this->assertSame('tags', $getIndexName->invoke($manager, IndexType::Tags, 'en'));
        $this->assertSame('tags', $getIndexName->invoke($manager, IndexType::Tags, 'la'));
        $this->assertSame('transcriptions_la', $getIndexName->invoke($manager, IndexType::Transcriptions, 'la'));
    }

    public function testTagsIndexTagFieldIsFilterable(): void
    {
        $manager = $this->createManager();
        $getTagsIndexSchema = new \ReflectionMethod(TypesenseSearchIndexManager::class, 'getTagsIndexSchema');
        $schema = $getTagsIndexSchema->invoke($manager, 'en');
        $fields = array_column($schema['fields'], null, 'name');

        $this->assertTrue($fields['tag']['facet']);
    }

    public function testGetIndexedTagsReturnsAllTagDocumentsAcrossPages(): void
    {
        $firstPageHits = [];
        for ($i = 0; $i < 250; $i++) {
            $firstPageHits[] = [
                'document' => [
                    'tag' => "system:tag$i",
                    'entity_ids' => [123],
                    'lemmata' => [[
                        'lemma' => 'lemma',
                        'table_id' => 42,
                        'chunk_id' => 1,
                        'from' => 0,
                        'to' => 3,
                    ]],
                ],
            ];
        }
        $firstPageHits[100] = ['document' => ['tag' => 'user:private-tag', 'entity_ids' => [999], 'lemmata' => []]];
        unset($firstPageHits[249]['document']['entity_ids'], $firstPageHits[249]['document']['lemmata']);

        $documents = $this->createMock(Documents::class);
        $page = 0;
        $documents->expects($this->exactly(2))
            ->method('search')
            ->with($this->callback(function (array $query) use (&$page): bool {
                $page++;
                return ($query['q'] ?? null) === '*' &&
                    ($query['query_by'] ?? null) === 'tag' &&
                    ($query['filter_by'] ?? null) === 'tag:=system:*' &&
                    ($query['max_filter_by_candidates'] ?? null) === 10000 &&
                    ($query['per_page'] ?? null) === 250 &&
                    ($query['include_fields'] ?? null) === 'tag,entity_ids,lemmata' &&
                    ($query['page'] ?? null) === $page;
            }))
            ->willReturnOnConsecutiveCalls(
                ['hits' => $firstPageHits],
                ['hits' => [['document' => ['tag' => 'system:last tag', 'entity_ids' => [456], 'lemmata' => []]]]]
            );

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $tags = $manager->getIndexedTags('system:');

        $this->assertCount(250, $tags);
        $this->assertSame([
            'tag' => 'system:tag0',
            'entity_ids' => [123],
            'lemmata' => [[
                'lemma' => 'lemma',
                'table_id' => 42,
                'chunk_id' => 1,
                'from' => 0,
                'to' => 3,
            ]],
        ], $tags[0]);
        $this->assertSame(['tag' => 'system:tag101', 'entity_ids' => [123], 'lemmata' => [[
            'lemma' => 'lemma',
            'table_id' => 42,
            'chunk_id' => 1,
            'from' => 0,
            'to' => 3,
        ]]], $tags[100]);
        $this->assertSame(['tag' => 'system:tag249', 'entity_ids' => [], 'lemmata' => []], $tags[248]);
        $this->assertSame(['tag' => 'system:last tag', 'entity_ids' => [456], 'lemmata' => []], $tags[249]);
    }

    public function testGetIndexedTagsReturnsAnEmptyArrayForAnEmptyIndex(): void
    {
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => []]);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->assertSame([], $manager->getIndexedTags('system:'));
    }

    public function testGetIndexedTagsThrowsWhenTheIndexCannotBeRead(): void
    {
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willThrowException(new \RuntimeException('Collection not found'));

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->expectException(SearchManagerException::class);
        $manager->getIndexedTags('system:');
    }

    public function testGetIndexedTagsFiltersUserPrefixAndRejectsOtherScopesFromHits(): void
    {
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->with($this->callback(fn(array $query): bool => ($query['filter_by'] ?? null) === 'tag:=456:*'))
            ->willReturn(['hits' => [
                ['document' => ['tag' => '456:private', 'entity_ids' => [1], 'lemmata' => []]],
                ['document' => ['tag' => '4567:other-user', 'entity_ids' => [2], 'lemmata' => []]],
                ['document' => ['tag' => 'system:global', 'entity_ids' => [3], 'lemmata' => []]],
            ]]);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->assertSame([
            ['tag' => '456:private', 'entity_ids' => [1], 'lemmata' => []],
        ], $manager->getIndexedTags('456:'));
    }

    public function testExtractTagsForTable(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [
                [
                    'type' => 'criticus',
                    'entries' => [
                        [
                            'from' => 10,
                            'to' => 12,
                            'lemma' => 'test lemma',
                            'tags' => ['tag1', 'tag2'],
                            'subEntries' => [
                                [
                                    'type' => 'fullCustom',
                                    'tags' => ['tag3'],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
        ];

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getCollationTableById')
            ->with($tableId)
            ->willReturn($ctData);

        $manager = $this->createManager(null, $collationTableManager);

        $tags = $manager->extractTagsForTable($tableId);

        $this->assertCount(1, $tags);
        $this->assertSame('42', $tags[0]['table_id']);
        $this->assertSame(10, $tags[0]['from']);
        $this->assertSame(12, $tags[0]['to']);
        $this->assertSame('test lemma', $tags[0]['lemma']);
        $this->assertSame(['tag1', 'tag2', 'tag3'], $tags[0]['tags']);
        $this->assertSame('criticus', $tags[0]['apparatus_type']);
        $this->assertSame(5, $tags[0]['chunk_id']);
        $this->assertSame('Edition title', $tags[0]['title']);
    }

    public function testExtractTagsForTableConvertsNestedLemmaText(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [
                [
                    'type' => 'criticus',
                    'entries' => [
                        [
                            'from' => 10,
                            'to' => 12,
                            'lemma' => [
                                [
                                    'text' => 'tagged ',
                                ],
                                [
                                    'type' => 'emphasis',
                                    'items' => [
                                        [
                                            'text' => 'lemma',
                                        ],
                                    ],
                                ],
                            ],
                            'tags' => ['tag1'],
                        ],
                    ],
                ],
            ],
        ];

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getCollationTableById')
            ->with($tableId)
            ->willReturn($ctData);

        $manager = $this->createManager(null, $collationTableManager);

        $tags = $manager->extractTagsForTable($tableId);

        $this->assertCount(1, $tags);
        $this->assertSame('tagged lemma', $tags[0]['lemma']);
    }

    public function testExtractTagsForTableUsesEditionTokensWhenLemmaIsEmpty(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'he',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'editionWitnessIndex' => 1,
            'witnesses' => [
                [
                    'tokens' => [
                        [
                            'tokenType' => 'word',
                            'text' => 'ignored',
                        ],
                    ],
                ],
                [
                    'tokens' => [
                        [
                            'tokenType' => 'word',
                            'text' => 'first',
                        ],
                        [
                            'tokenType' => 'word',
                            'text' => 'tagged',
                        ],
                        [
                            'tokenType' => 'word',
                            'text' => 'lemma',
                        ],
                        [
                            'tokenType' => 'empty',
                            'text' => '',
                        ],
                    ],
                ],
            ],
            'customApparatuses' => [
                [
                    'type' => 'criticus',
                    'entries' => [
                        [
                            'from' => 1,
                            'to' => 3,
                            'lemma' => '',
                            'tags' => ['tag1'],
                        ],
                    ],
                ],
            ],
        ];

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getCollationTableById')
            ->with($tableId)
            ->willReturn($ctData);

        $manager = $this->createManager(null, $collationTableManager);

        $tags = $manager->extractTagsForTable($tableId);

        $this->assertCount(1, $tags);
        $this->assertSame('tagged lemma', $tags[0]['lemma']);
    }

    public function testExtractTagsForTableUsesWorkTitleWhenTableTitleIsEmpty(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => 'dare-5',
            'title' => ' ',
            'customApparatuses' => [[
                'type' => 'criticus',
                'entries' => [[
                    'from' => 1,
                    'to' => 2,
                    'lemma' => 'tagged lemma',
                    'tags' => ['tag1'],
                ]],
            ]],
        ];

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getCollationTableById')
            ->with($tableId)
            ->willReturn($ctData);

        $workData = new WorkData();
        $workData->title = 'Work title';
        $workManager = $this->createMock(WorkManager::class);
        $workManager->expects($this->once())
            ->method('getWorkDataByDareId')
            ->with('dare')
            ->willReturn($workData);

        $manager = $this->createManager(
            collationTableManager: $collationTableManager,
            workManager: $workManager
        );

        $tags = $manager->extractTagsForTable($tableId);

        $this->assertSame('Work title', $tags[0]['title']);
    }

    public function testGetAllExtractedTags(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [
                [
                    'type' => 'criticus',
                    'entries' => [
                        [
                            'from' => 10,
                            'to' => 12,
                            'lemma' => 'test lemma',
                            'tags' => ['tag1'],
                        ],
                    ],
                ],
            ],
        ];

        $tableInfo = new \APM\CollationTable\TableInfo();
        $tableInfo->id = $tableId;

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getTablesInfo')
            ->willReturn([$tableInfo]);
        $collationTableManager->expects($this->exactly(2))
            ->method('getCollationTableById')
            ->with($tableId)
            ->willReturn($ctData);

        $manager = $this->createManager(null, $collationTableManager);

        $allTags = $manager->getAllExtractedTags();

        $this->assertArrayHasKey('tag1', $allTags);
        $this->assertSame('tag1', $allTags['tag1']['tag']);
        $this->assertSame([], $allTags['tag1']['entity_ids']);
        $this->assertCount(1, $allTags['tag1']['lemmata']);
        $expectedLemma = [
            'lemma' => 'test lemma',
            'table_id' => 42,
            'chunk_id' => 5,
            'from' => 10,
            'to' => 12,
            'title' => 'Edition title',
            'apparatus_type' => 'criticus',
        ];
        $this->assertSame($expectedLemma, $allTags['tag1']['lemmata'][0]);
    }

    public function testGetIndexedTagRetrievesTagDocument(): void
    {
        $documentData = [
            'id' => md5('system:tag1'),
            'tag' => 'system:tag1',
            'entity_ids' => [],
            'lemmata' => [],
        ];

        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturn($documentData);

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('offsetGet')
            ->with(md5('system:tag1'))
            ->willReturn($document);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->assertSame($documentData, $manager->getIndexedTag('tag1'));
    }

    public function testGetIndexedTagDoesNotQualifyAlreadyQualifiedSystemTag(): void
    {
        $documentData = [
            'id' => md5('system:tag1'),
            'tag' => 'system:tag1',
            'entity_ids' => [],
            'lemmata' => [],
        ];

        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturn($documentData);

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('offsetGet')
            ->with(md5('system:tag1'))
            ->willReturn($document);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->assertSame($documentData, $manager->getIndexedTag('system:tag1'));
    }

    public function testGetIndexedTagDoesNotRewriteOtherQualifiedScopes(): void
    {
        $documentData = [
            'id' => md5('user:tag1'),
            'tag' => 'user:tag1',
            'entity_ids' => [],
            'lemmata' => [],
        ];

        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturn($documentData);

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('offsetGet')
            ->with(md5('user:tag1'))
            ->willReturn($document);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->assertSame($documentData, $manager->getIndexedTag('user:tag1'));
    }

    public function testDeleteTagFromIndexDeletesTagDocument(): void
    {
        $documentData = [
            'id' => md5('system:tag1'),
            'tag' => 'system:tag1',
            'entity_ids' => [],
            'lemmata' => [],
        ];

        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturn($documentData);
        $document->expects($this->once())->method('delete');

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->exactly(2))
            ->method('offsetGet')
            ->with(md5('system:tag1'))
            ->willReturn($document);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->assertTrue($manager->deleteTagFromIndex('tag1'));
    }

    public function testDeleteTagsFromIndexPreservesEntityIdsAndOnlyChangesAffectedDocuments(): void
    {
        $entityTagId = md5('system:entity-tag');
        $removedTagId = md5('system:removed-tag');
        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => [
                ['document' => [
                    'id' => $entityTagId,
                    'tag' => 'entity-tag',
                    'entity_ids' => [123],
                    'lemmata' => [['table_id' => 42, 'lemma' => 'tagged lemma']],
                ]],
                ['document' => [
                    'id' => md5('unrelated-empty-tag'),
                    'tag' => 'unrelated-empty-tag',
                    'entity_ids' => [],
                    'lemmata' => [],
                ]],
                ['document' => [
                    'id' => md5('user:private-tag'),
                    'tag' => 'user:private-tag',
                    'entity_ids' => [456],
                    'lemmata' => [['table_id' => 42, 'lemma' => 'private lemma']],
                ]],
                ['document' => [
                    'id' => $removedTagId,
                    'tag' => 'removed-tag',
                    'entity_ids' => [],
                    'lemmata' => [['table_id' => 42, 'lemma' => 'removed lemma']],
                ]],
            ]]);

        $entityTagDocument = $this->createMock(Document::class);
        $entityTagDocument->expects($this->once())
            ->method('update')
            ->with(['lemmata' => []]);
        $entityTagDocument->expects($this->never())->method('delete');

        $removedTagDocument = $this->createMock(Document::class);
        $removedTagDocument->expects($this->once())->method('delete');
        $documents->expects($this->exactly(2))
            ->method('offsetGet')
            ->willReturnMap([
                [$entityTagId, $entityTagDocument],
                [$removedTagId, $removedTagDocument],
            ]);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $manager->deleteTagsFromIndex(42);
    }

    public function testUpdateTagsInIndexRemovesUserTagThatIsNoLongerUsedByTable(): void
    {
        $tableId = 42;
        $tagName = '1669758108459:private-tag';
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [],
        ];
        $collationTableManager = $this->createStub(CollationTableManager::class);
        $collationTableManager->method('getCollationTableById')->willReturn($ctData);

        $documentData = [
            'id' => md5($tagName),
            'tag' => $tagName,
            'entity_ids' => [],
            'lemmata' => [['lemma' => 'old lemma', 'table_id' => $tableId]],
        ];
        $document = $this->createMock(Document::class);
        $document->expects($this->once())->method('delete');

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => [['document' => $documentData]]]);
        $documents->expects($this->once())
            ->method('offsetGet')
            ->with(md5($tagName))
            ->willReturn($document);
        $documents->expects($this->never())->method('create');

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $this->assertTrue($manager->updateTagsInIndex($tableId));
    }

    public function testUpdateTagInIndexPreservesUserQualifiedName(): void
    {
        $tagName = '1669758108459:private-tag';
        $lemmata = [['lemma' => 'updated lemma', 'table_id' => 42]];
        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturn([
                'id' => md5($tagName),
                'tag' => $tagName,
                'entity_ids' => [123],
                'lemmata' => [],
            ]);
        $document->expects($this->once())
            ->method('update')
            ->with(['lemmata' => $lemmata]);
        $document->expects($this->never())->method('delete');

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->exactly(2))
            ->method('offsetGet')
            ->with(md5($tagName))
            ->willReturn($document);
        $documents->expects($this->never())->method('create');

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->assertTrue($manager->updateTagInIndex($tagName, 'en', [], $lemmata));
    }

    public function testUpdateTagsInIndexReplacesUserTagLemmataWithoutDeletingDocument(): void
    {
        $tableId = 42;
        $tagName = '1669758108459:private-tag';
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [[
                'type' => 'criticus',
                'entries' => [[
                    'from' => 10,
                    'to' => 12,
                    'lemma' => 'current lemma',
                    'tags' => [$tagName],
                ]],
            ]],
        ];
        $collationTableManager = $this->createStub(CollationTableManager::class);
        $collationTableManager->method('getCollationTableById')->willReturn($ctData);

        $documentData = [
            'id' => md5($tagName),
            'tag' => $tagName,
            'entity_ids' => [123],
            'lemmata' => [['lemma' => 'old lemma', 'table_id' => $tableId]],
        ];
        $updates = [];
        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturnCallback(function () use (&$documentData): array {
                return $documentData;
            });
        $document->expects($this->exactly(2))
            ->method('update')
            ->willReturnCallback(function (array $update) use (&$documentData, &$updates): array {
                $updates[] = $update;
                $documentData = array_merge($documentData, $update);
                return [];
            });
        $document->expects($this->never())->method('delete');

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => [['document' => $documentData]]]);
        $documents->expects($this->exactly(3))
            ->method('offsetGet')
            ->with(md5($tagName))
            ->willReturn($document);
        $documents->expects($this->never())->method('create');

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $this->assertTrue($manager->updateTagsInIndex($tableId));
        $this->assertSame([], $updates[0]['lemmata']);
        $this->assertSame('current lemma', $updates[1]['lemmata'][0]['lemma']);
        $this->assertSame([123], $documentData['entity_ids']);
    }

    public function testUpdateTagInIndexMigratesAnUnqualifiedDocumentAndPreservesEntityIds(): void
    {
        $lemmata = [['lemma' => 'updated lemma', 'table_id' => 42]];
        $legacyDocument = $this->createMock(Document::class);
        $legacyDocument->expects($this->once())
            ->method('retrieve')
            ->willReturn([
                'id' => md5('tag1'),
                'tag' => 'tag1',
                'entity_ids' => [123],
                'lemmata' => [['lemma' => 'old lemma', 'table_id' => 42]],
            ]);
        $legacyDocument->expects($this->once())->method('delete');

        $qualifiedDocument = $this->createMock(Document::class);
        $qualifiedDocument->expects($this->once())
            ->method('retrieve')
            ->willThrowException(new \RuntimeException('Not found'));

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->exactly(3))
            ->method('offsetGet')
            ->willReturnMap([
                [md5('system:tag1'), $qualifiedDocument],
                [md5('tag1'), $legacyDocument],
            ]);
        $documents->expects($this->once())
            ->method('create')
            ->with([
                'id' => md5('system:tag1'),
                'tag' => 'system:tag1',
                'entity_ids' => [123],
                'lemmata' => $lemmata,
            ]);

        $manager = $this->createManager($this->createTypesenseClient($documents));

        $this->assertTrue($manager->updateTagInIndex('tag1', 'en', [], $lemmata));
    }

    public function testUpdateTagsInIndexCreatesQualifiedDocument(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [[
                'type' => 'criticus',
                'entries' => [[
                    'from' => 10,
                    'to' => 12,
                    'lemma' => 'test lemma',
                    'tags' => ['tag1'],
                ]],
            ]],
        ];
        $collationTableManager = $this->createStub(CollationTableManager::class);
        $collationTableManager->method('getCollationTableById')->willReturn($ctData);

        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('retrieve')
            ->willThrowException(new \RuntimeException('Not found'));
        $legacyDocument = $this->createMock(Document::class);
        $legacyDocument->expects($this->once())
            ->method('retrieve')
            ->willThrowException(new \RuntimeException('Not found'));

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => []]);
        $documents->expects($this->exactly(2))
            ->method('offsetGet')
            ->willReturnMap([
                [md5('system:tag1'), $document],
                [md5('tag1'), $legacyDocument],
            ]);
        $documents->expects($this->once())
            ->method('create')
            ->with($this->callback(function (array $documentData): bool {
                return ($documentData['id'] ?? null) === md5('system:tag1')
                    && ($documentData['tag'] ?? null) === 'system:tag1'
                    && count($documentData['lemmata'] ?? []) === 1;
            }));

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $this->assertTrue($manager->updateTagsInIndex($tableId));
    }

    public function testUpdateTagsInIndexKeepsDocumentWhenTagIsStillUsedByTable(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [[
                'type' => 'criticus',
                'entries' => [[
                    'from' => 10,
                    'to' => 12,
                    'lemma' => 'current lemma',
                    'tags' => ['tag1'],
                ]],
            ]],
        ];
        $collationTableManager = $this->createStub(CollationTableManager::class);
        $collationTableManager->method('getCollationTableById')->willReturn($ctData);

        $documentData = [
            'id' => md5('system:tag1'),
            'tag' => 'system:tag1',
            'entity_ids' => [],
            'lemmata' => [['lemma' => 'old lemma', 'table_id' => $tableId]],
        ];
        $deleteCalled = false;
        $updates = [];
        $document = $this->createMock(Document::class);
        $document->expects($this->any())
            ->method('delete')
            ->willReturnCallback(function () use (&$deleteCalled): array {
                $deleteCalled = true;
                return [];
            });
        $document->expects($this->any())
            ->method('update')
            ->willReturnCallback(function (array $update) use (&$documentData, &$updates): array {
                $updates[] = $update;
                $documentData = array_merge($documentData, $update);
                return [];
            });
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturnCallback(function () use (&$documentData): array {
                return $documentData;
            });

        $legacyDocument = $this->createMock(Document::class);
        $legacyDocument->expects($this->once())
            ->method('retrieve')
            ->willThrowException(new \RuntimeException('Not found'));

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => [['document' => $documentData]]]);
        $documents->expects($this->exactly(4))
            ->method('offsetGet')
            ->willReturnMap([
                [md5('system:tag1'), $document],
                [md5('tag1'), $legacyDocument],
            ]);
        $documents->expects($this->never())->method('create');

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $this->assertTrue($manager->updateTagsInIndex($tableId));
        $this->assertFalse($deleteCalled);
        $this->assertSame([
            ['lemmata' => []],
            [
                'lemmata' => [
                    [
                        'lemma' => 'current lemma',
                        'table_id' => $tableId,
                        'chunk_id' => 5,
                        'from' => 10,
                        'to' => 12,
                        'title' => 'Edition title',
                        'apparatus_type' => 'criticus',
                    ],
                ],
                'entity_ids' => [],
            ],
        ], $updates);
        $this->assertSame([
            [
                'lemma' => 'current lemma',
                'table_id' => $tableId,
                'chunk_id' => 5,
                'from' => 10,
                'to' => 12,
                'title' => 'Edition title',
                'apparatus_type' => 'criticus',
            ],
        ], $documentData['lemmata']);
    }

    public function testUpdateTagsInIndexThrowsWhenTagCreationFails(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [[
                'type' => 'criticus',
                'entries' => [[
                    'from' => 10,
                    'to' => 12,
                    'lemma' => 'current lemma',
                    'tags' => ['tag1'],
                ]],
            ]],
        ];
        $collationTableManager = $this->createStub(CollationTableManager::class);
        $collationTableManager->method('getCollationTableById')->willReturn($ctData);

        $notFoundDocument = $this->createMock(Document::class);
        $notFoundDocument->expects($this->exactly(2))
            ->method('retrieve')
            ->willThrowException(new \RuntimeException('Not found'));

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => []]);
        $documents->expects($this->exactly(2))
            ->method('offsetGet')
            ->willReturnMap([
                [md5('system:tag1'), $notFoundDocument],
                [md5('tag1'), $notFoundDocument],
            ]);
        $documents->expects($this->once())
            ->method('create')
            ->willThrowException(new \RuntimeException('Typesense unavailable'));

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $this->expectException(SearchManagerException::class);
        $manager->updateTagsInIndex($tableId);
    }

    public function testUpdateTagsInIndexThrowsWhenExistingTagUpdateFails(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [[
                'type' => 'criticus',
                'entries' => [[
                    'from' => 10,
                    'to' => 12,
                    'lemma' => 'current lemma',
                    'tags' => ['tag1'],
                ]],
            ]],
        ];
        $collationTableManager = $this->createStub(CollationTableManager::class);
        $collationTableManager->method('getCollationTableById')->willReturn($ctData);

        $documentData = [
            'id' => md5('system:tag1'),
            'tag' => 'system:tag1',
            'entity_ids' => [],
            'lemmata' => [['lemma' => 'old lemma', 'table_id' => $tableId]],
        ];
        $updateCount = 0;
        $document = $this->createMock(Document::class);
        $document->expects($this->exactly(2))
            ->method('update')
            ->willReturnCallback(function (array $update) use (&$documentData, &$updateCount): array {
                if ($updateCount++ === 1) {
                    throw new \RuntimeException('Typesense unavailable');
                }
                $documentData = array_merge($documentData, $update);
                return [];
            });
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturnCallback(function () use (&$documentData): array {
                return $documentData;
            });

        $legacyDocument = $this->createMock(Document::class);
        $legacyDocument->expects($this->once())
            ->method('retrieve')
            ->willThrowException(new \RuntimeException('Not found'));

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => [['document' => $documentData]]]);
        $documents->expects($this->exactly(4))
            ->method('offsetGet')
            ->willReturnMap([
                [md5('system:tag1'), $document],
                [md5('tag1'), $legacyDocument],
            ]);

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $this->expectException(SearchManagerException::class);
        $manager->updateTagsInIndex($tableId);
    }

    public function testUpdateTagsInIndexThrowsWhenCleanupDeleteFails(): void
    {
        $tableId = 42;
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [],
        ];
        $collationTableManager = $this->createStub(CollationTableManager::class);
        $collationTableManager->method('getCollationTableById')->willReturn($ctData);

        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('delete')
            ->willThrowException(new \RuntimeException('Typesense unavailable'));

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->once())
            ->method('search')
            ->willReturn(['hits' => [['document' => [
                'id' => md5('system:tag1'),
                'tag' => 'system:tag1',
                'entity_ids' => [],
                'lemmata' => [['lemma' => 'old lemma', 'table_id' => $tableId]],
            ]]]]);
        $documents->expects($this->once())
            ->method('offsetGet')
            ->with(md5('system:tag1'))
            ->willReturn($document);

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $this->expectException(SearchManagerException::class);
        $manager->updateTagsInIndex($tableId);
    }

    public function testUpdateExtractedTagInIndexUpdatesTagDocument(): void
    {
        $tableId = 42;
        $tagName = '1669758108459:tag1';
        $ctData = [
            'type' => 'edition',
            'lang' => 'la',
            'chunkId' => '1-5',
            'title' => 'Edition title',
            'customApparatuses' => [
                [
                    'type' => 'criticus',
                    'entries' => [
                        [
                            'from' => 10,
                            'to' => 12,
                            'lemma' => 'test lemma',
                            'tags' => [$tagName],
                        ],
                    ],
                ],
            ],
        ];

        $tableInfo = new \APM\CollationTable\TableInfo();
        $tableInfo->id = $tableId;

        $collationTableManager = $this->createMock(CollationTableManager::class);
        $collationTableManager->expects($this->once())
            ->method('getTablesInfo')
            ->willReturn([$tableInfo]);
        $collationTableManager->expects($this->exactly(2))
            ->method('getCollationTableById')
            ->with($tableId)
            ->willReturn($ctData);

        $document = $this->createMock(Document::class);
        $document->expects($this->once())
            ->method('retrieve')
            ->willReturn([
                'id' => md5($tagName),
                'tag' => $tagName,
                'entity_ids' => [],
                'lemmata' => [],
            ]);
        $document->expects($this->once())
            ->method('update')
            ->with([
                'lemmata' => [
                    [
                        'lemma' => 'test lemma',
                        'table_id' => 42,
                        'chunk_id' => 5,
                        'from' => 10,
                        'to' => 12,
                        'title' => 'Edition title',
                        'apparatus_type' => 'criticus',
                    ],
                ],
            ]);

        $documents = $this->createMock(Documents::class);
        $documents->expects($this->exactly(2))
            ->method('offsetGet')
            ->with(md5($tagName))
            ->willReturn($document);

        $manager = $this->createManager($this->createTypesenseClient($documents), $collationTableManager);

        $this->assertTrue($manager->updateExtractedTagInIndex($tagName));
    }

    private function createManager(
        ?Client $client = null,
        ?CollationTableManager $collationTableManager = null,
        ?ApmEntitySystemInterface $entitySystem = null,
        ?SystemMainDataCache $cache = null,
        ?WorkManager $workManager = null
    ): TypesenseSearchIndexManager
    {
        return new TypesenseSearchIndexManager(
            $client ?? $this->createTypesenseClient($this->createStub(Documents::class)),
            $cache ?? $this->createStub(SystemMainDataCache::class),
            $this->createStub(LoggerInterface::class),
            $this->createStub(DocumentManager::class),
            $this->createStub(TranscriptionManager::class),
            $entitySystem ?? $this->createStub(ApmEntitySystemInterface::class),
            $collationTableManager ?? $this->createStub(CollationTableManager::class),
            $workManager ?? $this->createStub(WorkManager::class),
            $this->createStub(LemmatizerInterface::class),
            $this->createStub(LanguageManager::class),
        );
    }

    private function createTypesenseClient(Documents $documents): Client
    {
        $collection = $this->createStub(Collection::class);
        $collection->documents = $documents;

        $collections = $this->createStub(Collections::class);
        $collections->method('offsetGet')->willReturn($collection);

        $client = new Client([
            'api_key' => 'test',
            'nodes' => [[
                'host' => 'localhost',
                'port' => 8108,
                'protocol' => 'http',
            ]],
        ]);
        $client->collections = $collections;

        return $client;
    }
}
