<?php

namespace APM\Api;

use APM\System\ApmContainerKey;
use APM\System\Cache\SystemMainDataCache;
use APM\System\Config\ApmSystemConfig;
use APM\System\Config\VersionConfig;
use APM\System\Lemmatizer\LemmatizerInterface;
use APM\System\Search\Exception\SearchManagerException;
use APM\System\Search\IndexType;
use APM\System\Search\SearchIndexManager;
use APM\System\Search\SearchQueryResult;
use APM\System\SystemManager;
use PHPUnit\Framework\TestCase;
use Psr\Container\ContainerInterface;
use Psr\Http\Message\ServerRequestInterface as Request;
use Psr\Log\LoggerInterface;
use Slim\Psr7\Response;

class ApiSearchTest extends TestCase
{
    public function testSearchDelegatesTokenQueryToSearchIndexManager(): void
    {
        $searchManager = $this->createMock(SearchIndexManager::class);
        $searchManager->expects($this->once())
            ->method('searchToken')
            ->with(IndexType::Transcriptions, 'ar', 'second', false, 2, '', 0, 10)
            ->willReturn(new SearchQueryResult([['document' => ['id' => '1']]], 2, false));

        $controller = new ApiSearch($this->createContainer($searchManager));

        $controller->search($this->createSearchRequest(''), new Response());
    }

    public function testSearchPassesCreatorIdToSearchIndexManager(): void
    {
        $searchManager = $this->createMock(SearchIndexManager::class);
        $searchManager->expects($this->once())
            ->method('searchToken')
            ->with(IndexType::Transcriptions, 'ar', 'second', false, 2, '', 1466467653105, 10)
            ->willReturn(new SearchQueryResult([], 2, true));

        $controller = new ApiSearch($this->createContainer($searchManager));

        $controller->search($this->createSearchRequest('1466467653105'), new Response());
    }

    public function testGetTagsReturnsAllIndexedTagFields(): void
    {
        $tags = [[
            'tag' => 'tag1',
            'entity_ids' => [123],
            'lemmata' => [[
                'lemma' => 'lemma',
                'table_id' => 42,
                'chunk_id' => 1,
                'from' => 0,
                'to' => 3,
            ]],
        ]];
        $searchManager = $this->createMock(SearchIndexManager::class);
        $searchManager->expects($this->once())
            ->method('getIndexedTags')
            ->willReturn($tags);

        $controller = new ApiSearch($this->createContainer($searchManager));

        $response = $controller->getTags($this->createStub(Request::class), new Response());
        $responseData = json_decode((string)$response->getBody(), true);

        $this->assertSame('OK', $responseData['status']);
        $this->assertIsString($responseData['serverTime']);
        $this->assertSame($tags, $responseData['tags']);
    }

    public function testGetTagsReturnsAnErrorWhenTheIndexCannotBeRead(): void
    {
        $searchManager = $this->createMock(SearchIndexManager::class);
        $searchManager->expects($this->once())
            ->method('getIndexedTags')
            ->willThrowException(new SearchManagerException('Index unavailable'));

        $controller = new ApiSearch($this->createContainer($searchManager));

        $response = $controller->getTags($this->createStub(Request::class), new Response());
        $responseData = json_decode((string)$response->getBody(), true);

        $this->assertSame(500, $response->getStatusCode());
        $this->assertSame('Typesense query problem', $responseData['status']);
        $this->assertSame([], $responseData['tags']);
        $this->assertSame('Index unavailable', $responseData['errorData']);
    }

    private function createSearchRequest(string $creatorId): Request
    {
        $request = $this->createStub(Request::class);
        $request->method('getParsedBody')->willReturn([
            'corpus' => 'transcriptions',
            'searched_phrase' => 'first second',
            'title' => '',
            'creatorId' => $creatorId,
            'keywordDistance' => 0,
            'lemmatize' => false,
            'lang' => 'ar',
            'queryPage' => 2,
        ]);
        return $request;
    }

    private function createContainer(SearchIndexManager $searchManager): ContainerInterface
    {
        $config = new ApmSystemConfig(new VersionConfig('', '', ''));
        $systemManager = $this->createStub(SystemManager::class);
        $logger = $this->createStub(LoggerInterface::class);

        $container = $this->createStub(ContainerInterface::class);
        $container->method('get')->willReturnMap([
            [ApmSystemConfig::class, $config],
            [SystemManager::class, $systemManager],
            [ApmContainerKey::API_USER_ID, 1],
            [LoggerInterface::class, $logger],
            [SearchIndexManager::class, $searchManager],
            [LemmatizerInterface::class, $this->createStub(LemmatizerInterface::class)],
            [SystemMainDataCache::class, $this->createStub(SystemMainDataCache::class)],
        ]);

        return $container;
    }
}