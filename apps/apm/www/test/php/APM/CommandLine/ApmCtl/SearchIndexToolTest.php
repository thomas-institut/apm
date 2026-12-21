<?php

namespace APM\CommandLine\ApmCtl;

use APM\CollationTable\CollationTableManager;
use APM\EntitySystem\ApmEntitySystemInterface;
use APM\System\Document\DocumentManager;
use APM\System\Search\SearchIndexManager;
use APM\System\Search\TypesenseSearchIndexManager;
use APM\System\Transcription\TranscriptionManager;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class SearchIndexToolTest extends TestCase
{
    private function createSearchIndexTool(SearchIndexManager $searchIndexManager): SearchIndexTool
    {
        return new SearchIndexTool(
            $this->createStub(LoggerInterface::class),
            $searchIndexManager,
            $this->createStub(TranscriptionManager::class),
            $this->createStub(ApmEntitySystemInterface::class),
            $this->createStub(DocumentManager::class),
            $this->createStub(CollationTableManager::class)
        );
    }

    public function testUpdateItemEditionUpdatesTheRequestedTable(): void
    {
        $searchIndexManager = $this->createMock(SearchIndexManager::class);
        $searchIndexManager->expects($this->once())
            ->method('updateEditionInIndex')
            ->with(123)
            ->willReturn(true);

        $tool = $this->createSearchIndexTool($searchIndexManager);

        $result = $tool->run(4, ['apmctl', 'update-item', 'ed', '123']);

        $this->assertSame(0, $result);
    }

    public function testUpdateItemEditionSucceedsWhenEditionIsAlreadyCurrent(): void
    {
        $searchIndexManager = $this->createMock(SearchIndexManager::class);
        $searchIndexManager->expects($this->once())
            ->method('updateEditionInIndex')
            ->with(123)
            ->willReturn(false);

        $tool = $this->createSearchIndexTool($searchIndexManager);

        $result = $tool->run(4, ['apmctl', 'update-item', 'ed', '123']);

        $this->assertSame(0, $result);
    }

    #[DataProvider('invalidTableIdProvider')]
    public function testUpdateItemEditionRejectsInvalidTableIds(string $tableId): void
    {
        $searchIndexManager = $this->createMock(SearchIndexManager::class);
        $searchIndexManager->expects($this->never())->method('updateEditionInIndex');

        $tool = $this->createSearchIndexTool($searchIndexManager);

        $result = $tool->run(4, ['apmctl', 'update-item', 'ed', $tableId]);

        $this->assertSame(1, $result);
    }

    public static function invalidTableIdProvider(): array
    {
        return [
            'zero' => ['0'],
            'negative' => ['-1'],
            'non-numeric' => ['12abc'],
            'integer overflow' => ['999999999999999999999999999999999999'],
        ];
    }

    public function testUpdateItemEditionRequiresTableId(): void
    {
        $searchIndexManager = $this->createMock(SearchIndexManager::class);
        $searchIndexManager->expects($this->never())->method('updateEditionInIndex');

        $tool = $this->createSearchIndexTool($searchIndexManager);

        $result = $tool->run(3, ['apmctl', 'update-item', 'ed']);

        $this->assertSame(1, $result);
    }

    public function testShowItemTagAcceptsSystemQualifiedTagName(): void
    {
        $tagInfo = [
            'tag' => 'system:Probetag',
            'entity_ids' => [123],
            'lemmata' => [],
        ];
        $searchIndexManager = $this->createMock(TypesenseSearchIndexManager::class);
        $searchIndexManager->expects($this->once())
            ->method('getIndexedTag')
            ->with('system:Probetag')
            ->willReturn($tagInfo);

        $tool = $this->createSearchIndexTool($searchIndexManager);

        ob_start();
        $result = $tool->run(4, ['apmctl', 'show-item', 'tg', 'system:Probetag']);
        $output = ob_get_clean();

        $this->assertSame(0, $result);
        $this->assertStringContainsString("Tag: 'system:Probetag'", $output);
        $this->assertStringContainsString('Entity IDs: [123]', $output);
    }

    public function testShowItemTagPrintsSystemPrefixForUnqualifiedInput(): void
    {
        $tagInfo = [
            'tag' => 'system:Probetag',
            'entity_ids' => [],
            'lemmata' => [],
        ];
        $searchIndexManager = $this->createMock(TypesenseSearchIndexManager::class);
        $searchIndexManager->expects($this->once())
            ->method('getIndexedTag')
            ->with('Probetag')
            ->willReturn($tagInfo);

        $tool = $this->createSearchIndexTool($searchIndexManager);

        ob_start();
        $result = $tool->run(4, ['apmctl', 'show-item', 'tg', 'Probetag']);
        $output = ob_get_clean();

        $this->assertSame(0, $result);
        $this->assertStringContainsString("Tag: 'system:Probetag'", $output);
        $this->assertStringNotContainsString("Tag: 'Probetag'", $output);
    }

    public function testShowItemTagReportsMissingQualifiedTag(): void
    {
        $searchIndexManager = $this->createMock(TypesenseSearchIndexManager::class);
        $searchIndexManager->expects($this->once())
            ->method('getIndexedTag')
            ->with('system:Probetag')
            ->willReturn(null);

        $tool = $this->createSearchIndexTool($searchIndexManager);

        ob_start();
        $result = $tool->run(4, ['apmctl', 'show-item', 'tg', 'system:Probetag']);
        $output = ob_get_clean();

        $this->assertSame(0, $result);
        $this->assertStringContainsString("Tag 'system:Probetag' not found in index", $output);
    }

}