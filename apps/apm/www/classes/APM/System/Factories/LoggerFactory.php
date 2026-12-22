<?php

namespace APM\System\Factories;

use APM\Core\Logger\RequestIdLoggerProcessor;
use APM\System\Config\ApmSystemConfig;
use APM\ToolBox\IpAddressDetector;
use Exception;
use Monolog\Handler\ErrorLogHandler;
use Monolog\Handler\StreamHandler;
use Monolog\Level;
use Monolog\Logger;
use Monolog\Processor\WebProcessor;
use Psr\Container\ContainerExceptionInterface;
use Psr\Container\ContainerInterface;
use Psr\Container\NotFoundExceptionInterface;

class LoggerFactory
{

    private static array $serverLoggerFields = [
        'host' => 'HTTP_HOST',
        'method' => 'REQUEST_METHOD',
        'url' => 'REQUEST_URI',
        'ip' => 'REMOTE_ADDR',
        'referrer' => 'HTTP_REFERER',
    ];


    private static function createBasicLogger(ApmSystemConfig $config): Logger
    {
        $loggerLevel = Level::Info;
        if ($config->log->includeDebugInfo) {
            $loggerLevel = Level::Debug;
        }

        $logger = new Logger($config->log->appName);

        if ($config->log->fileName !== '') {
            try {
                $logStream = new StreamHandler($config->log->fileName,
                    $loggerLevel);
            } catch (Exception) { // @codeCoverageIgnore
                return $logger;  // @codeCoverageIgnore
            }
            $logger->pushHandler($logStream);
        }
        return $logger;
    }

    public static function create(ApmSystemConfig $config): Logger
    {
        $logger = self::createBasicLogger($config);

        if ($config->log->inPhpErrorHandler) {
            // Cannot set this in testing, so, let's ignore it
            $phpLog = new ErrorLogHandler(); // @codeCoverageIgnore
            $logger->pushHandler($phpLog); // @codeCoverageIgnore
        }

        $fields = self::$serverLoggerFields;

        $ipAddressDetector = new IpAddressDetector();

        if (isset($_SERVER['HTTP_X_FORWARDED_FOR'])) {
            $fields['ip'] = $ipAddressDetector->getIpAddress();
        }

        $logger->pushProcessor(new WebProcessor(null, $fields));
        $logger->pushProcessor(new RequestIdLoggerProcessor());

        return $logger;
    }

    /**
     * @throws NotFoundExceptionInterface
     * @throws ContainerExceptionInterface
     */
    public static function createForCli(ContainerInterface $ci): Logger
    {
        $config = $ci->get(ApmSystemConfig::class);
        $logger = self::createBasicLogger($config)->withName($config->log->appName . '.CLI');

        if ($config->log->inStdErr) {
            $stdErrLog = new ErrorLogHandler();
            $logger->pushHandler($stdErrLog);
        }

        $processUser = $ci->get('processUserInfoArray');
        $cmd = $ci->get('cmd');
        $pid = $ci->get('pid');
        $logger->pushProcessor(
            function ($record) use ($processUser, $cmd, $pid) {
                $record['extra']['unixUser'] = $processUser['name'];
                $record['extra']['pid'] = $pid;
                if (isset($cmd) && $cmd !== '') {
                    $record['extra']['cmd'] = $cmd;
                }
                return $record;
            });
        return $logger;
    }
}