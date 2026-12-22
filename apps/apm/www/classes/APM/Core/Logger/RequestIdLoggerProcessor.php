<?php

namespace APM\Core\Logger;

use Monolog\LogRecord;
use Monolog\Processor\ProcessorInterface;
use ThomasInstitut\EntitySystem\Tid;

class RequestIdLoggerProcessor implements ProcessorInterface
{
    private string $requestId;

    public function __construct()
    {
        $this->requestId = Tid::toBase36String(Tid::generateUnique());
    }

    public function __invoke(LogRecord $record): LogRecord
    {
        $record->extra['requestId'] = $this->requestId;
        return $record;
    }
}