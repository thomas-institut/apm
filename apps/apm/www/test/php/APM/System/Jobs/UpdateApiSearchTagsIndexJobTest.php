<?php

namespace APM\System\Jobs;

use APM\System\Search\SearchIndexManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use RuntimeException;

class UpdateApiSearchTagsIndexJobTest extends TestCase
{
    public function testRunUpdatesTagsForTheTable(): void
    {
        $searchIndexManager = $this->createMock(SearchIndexManager::class);
        $searchIndexManager->expects($this->once())
            ->method('updateTagsInIndex')
            ->with(57)
            ->willReturn(true);
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects($this->never())->method('error');

        $job = new UpdateApiSearchTagsIndexJob($searchIndexManager, $logger);

        $this->assertTrue($job->run([57], 'Update tags index for table 57'));
    }

    public function testRunLogsErrorsAndReturnsFalseForRetry(): void
    {
        $searchIndexManager = $this->createMock(SearchIndexManager::class);
        $searchIndexManager->expects($this->once())
            ->method('updateTagsInIndex')
            ->with(57)
            ->willThrowException(new RuntimeException('Typesense unavailable'));
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects($this->once())
            ->method('error')
            ->with($this->stringContains('Error updating tags index for table 57: Typesense unavailable'));

        $job = new UpdateApiSearchTagsIndexJob($searchIndexManager, $logger);

        $this->assertFalse($job->run([57], 'Update tags index for table 57'));
    }

    public function testJobIsUniqueAndUsesTheSearchIndexRetryInterval(): void
    {
        $job = new UpdateApiSearchTagsIndexJob(
            $this->createStub(SearchIndexManager::class),
            $this->createStub(LoggerInterface::class)
        );

        $this->assertTrue($job->mustBeUnique());
        $this->assertSame(2, $job->minTimeBetweenSchedules());
    }
}