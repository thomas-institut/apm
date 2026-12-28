<?php

namespace APM\Site;

use APM\System\Config\ApmSystemConfig;
use APM\ToolBox\BaseUrlDetector;
use ThomasInstitut\TimeString\TimeString;

final class AppSettings
{
    public string $info;
    public string $baseUrl;
    public bool $devMode;
    public bool $showLanguageSelector;
    public string $copyrightNotice;
    public string $appName;
    public string $appVersion;
    public string $versionDate;
    public string $versionExtra;
    public string $cacheDataId;

    public AppUrls $urls;


    static public function generateFromConfig(ApmSystemConfig $config): self
    {
        $now = TimeString::now();
        $settings = new AppSettings();
        $settings->info = "Auto generated $now";
        $settings->baseUrl = BaseUrlDetector::detectBaseUrl($config->general->subDir);
        $settings->devMode = $config->general->devMode;
        $settings->showLanguageSelector = false;
        $settings->copyrightNotice = $config->general->copyrightNotice;
        $settings->appName = $config->general->appName;
        $settings->appVersion = $config->version->version;
        $settings->versionDate = $config->version->versionDate;
        $settings->versionExtra = $config->version->versionExtra;
        $settings->cacheDataId = $config->version->jsAppCacheDataId;

        $urls = new AppUrls();
        $urls->apmWiki = $config->url->apmWiki;
        $urls->bilderberg = $config->url->bilderberg;
        $urls->uniKoeln = $config->url->uniKoeln;
        $urls->localImageRepository = $config->url->localImageRepository;
        $urls->fontCss = $config->url->fontCss;
        $urls->thomasInstitut = $config->url->thomasInstitut;
        $urls->averroesProjectWebsite = $config->url->averroesProjectWebsite;
        $settings->urls = $urls;

        return $settings;

    }
}