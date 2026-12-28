<?php

namespace APM\Core\Logger;

use Monolog\LogRecord;
use Monolog\Processor\ProcessorInterface;
use ThomasInstitut\EntitySystem\Tid;

readonly class UserIdLoggerProcessor implements ProcessorInterface
{
    public function __construct(private int $userId)
    {
    }

    public function __invoke(LogRecord $record): LogRecord
    {
        $record->extra['userId'] = Tid::toBase36String($this->userId);
        return $record;
    }
}