<?php

namespace APM\System\Jobs;

use APM\System\Search\SearchIndexManager;
use Psr\Log\LoggerInterface;
use ThomasInstitut\JobQueue\JobHandlerInterface;
use Throwable;

readonly class UpdateApiSearchTagsIndexJob implements JobHandlerInterface
{
    public function __construct(
        private SearchIndexManager $searchIndexManager,
        private LoggerInterface    $logger
    )
    {
    }

    public function run(array $payload, string $jobName): bool
    {
        $tableId = $payload[0];
        try {
            $this->searchIndexManager->updateTagsInIndex($tableId);
            return true;
        } catch (Throwable $e) {
            $this->logger->error("Error updating tags index for table $tableId: " . $e->getMessage());
            return false;
        }
    }

    public function mustBeUnique(): bool
    {
        return true;
    }

    public function minTimeBetweenSchedules(): int
    {
        return 2;
    }
}