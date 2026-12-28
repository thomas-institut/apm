<?php

namespace APM;

use APM\System\ConfigLoader;

class SystemConfigArray
{

    const string EtcPath = '/etc/ti';

    /**
     * Gets the system configuration array from configuration files
     *
     * If the configuration could not be loaded, returns a string with an error message.
     *
     * @return array|string
     */
    static public function get(): array|string
    {
        $rootPath = __DIR__ . '/../..';
        $paths =["$rootPath/config.yaml"];

        if (isset($_SERVER['HTTP_HOST'])) {
            $sanitizedHost = str_replace(':', '__', $_SERVER['HTTP_HOST']);
            $paths[] = "$rootPath/$sanitizedHost.config.yaml";
            $paths[] = self::EtcPath . '/' . $sanitizedHost . '.config.yaml';
        }
        $paths[] =self::EtcPath . '/apm.config.yaml';
        $config = ConfigLoader::getConfig(["$rootPath/version.yaml", "$rootPath/defaults.yaml"], $paths);

        if ($config === null) {
            return ConfigLoader::getErrorMessage();
        }
        $config['baseFullPath'] = $rootPath;
        return $config;
    }


}