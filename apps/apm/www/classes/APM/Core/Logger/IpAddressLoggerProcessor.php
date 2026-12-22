<?php

namespace APM\Core\Logger;

use Monolog\LogRecord;
use Monolog\Processor\ProcessorInterface;

readonly class IpAddressLoggerProcessor implements ProcessorInterface
{

    public function __construct(private string $ipAddress)
    {
    }

    public function __invoke(LogRecord $record): LogRecord
    {
        $record->extra['ip'] = $this->ipAddress;

        return $record;
    }
}