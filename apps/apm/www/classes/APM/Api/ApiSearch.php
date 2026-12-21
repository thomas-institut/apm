<?php

namespace APM\Api;

use APM\System\Cache\CacheKey;
use APM\System\Cache\SystemMainDataCache;
use APM\System\Config\ApmSystemConfig;
use APM\System\Lemmatizer\LemmatizerInterface;
use APM\System\Search\Exception\SearchManagerException;
use APM\System\Search\IndexType;
use APM\System\Search\SearchIndexManager;
use Psr\Container\ContainerInterface;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use RuntimeException;
use ThomasInstitut\DataCache\ItemNotInCacheException;
use ThomasInstitut\Http\HttpStatus;
use ThomasInstitut\TimeString\TimeString;

class ApiSearch extends ApiController
{

    const string CLASS_NAME = 'Search';
    private ApmSystemConfig $systemConfig;

    private SearchIndexManager $searchManager;

    private SystemMainDataCache $cache;


    private LemmatizerInterface $lemmatizer;

    public function __construct(ContainerInterface $ci)
    {
        parent::__construct($ci);
        $this->systemConfig = $ci->get(ApmSystemConfig::class);

        /** @var SearchIndexManager $sm */
        $sm = $ci->get(SearchIndexManager::class);
        $this->searchManager = $sm;

        /** @var LemmatizerInterface $lemmatizer */
        $lemmatizer = $ci->get(LemmatizerInterface::class);
        $this->lemmatizer = $lemmatizer;

        $this->cache = $ci->get(SystemMainDataCache::class);
    }

    /**
     * searches in a Typesense index and returns an api response to js
     * @param Request $request
     * @param Response $response
     * @return Response
     * @throws ItemNotInCacheException
     */
    public function search(Request $request, Response $response): Response
    {

        // Name of the index that should be queried and informative variables for the API response
        // Informative variables for the API response
        $status = 'OK';
        $now = TimeString::now();

        // Get user's input
        $postParams = $request->getParsedBody();
        $corpus = $postParams['corpus'];
        $searchedPhrase = $this->removeSpaces(strtolower($postParams['searched_phrase'])); // Lower-case and without additional blanks
        $title = $postParams['title'];
        $creatorId = isset($postParams['creatorId']) && $postParams['creatorId'] !== ''
            ? (int)$postParams['creatorId']
            : 0;
        $keywordDistance = $postParams['keywordDistance'];
        $lemmatize = filter_var($postParams['lemmatize'], FILTER_VALIDATE_BOOLEAN);
        $lang = $postParams['lang'] ?? 'detect';

        // Check if it as a new query or a query for more pages of a running query
        $queryPage = $postParams['queryPage'] ?? 1;

        // Name of the index to query
        $indexName = $this->getIndexName($corpus, $lang);
        $indexType = $corpus === 'transcriptions' ? IndexType::Transcriptions : IndexType::Editions;

        $this->setApiCallName(self::CLASS_NAME . ':' . __FUNCTION__ . ':' . $indexName);

        // Log query
        $this->logger->debug("Input parameters", ['text' => $searchedPhrase, 'keywordDistance' => $keywordDistance, 'lang' => $lang, 'lemmatize' => $lemmatize]);

        // If wished, lemmatize searched keywords
        if ($lemmatize) {
            $tokensForQuery = $this->getLemmata($searchedPhrase, $lang);
            $lemmata = $tokensForQuery;
        } else {
            $tokensForQuery = explode(" ", $searchedPhrase);
            $tokensForQuery = $this->sortTokensForQuery($tokensForQuery);
            $lemmata = [''];

            foreach ($tokensForQuery as $ignored) {
                $lemmata[] = '';
            }
        }

        if ($tokensForQuery[0] === '*') {
            $pageSize = 30;
        } elseif (count($tokensForQuery) > 2) {
            $pageSize = 20;
        } elseif (count($tokensForQuery) > 1) {
            $pageSize = 10;
        } else {
            $pageSize = $this->systemConfig->typesense->defaultPageSize;
        }

        // Query index
        try {
            $query = $this->searchManager->searchToken(
                $indexType,
                $lang,
                $tokensForQuery[0],
                $lemmatize,
                $queryPage,
                $title,
                $creatorId,
                $pageSize
            );
        } catch (SearchManagerException $e) {
            $status = "Typesense query problem";
            return $this->responseWithJson($response,
                [
                    'searched_phrase' => $searchedPhrase,
                    'queried_token' => $tokensForQuery,
                    'matches' => [],
                    'serverTime' => $now,
                    'status' => $status,
                    // Pass the error message to JS
                    'errorData' => $e->getMessage()
                ]);
        }

        // ApiResponse
        return $this->responseWithJson($response, [
            'index' => $indexName,
            'searched_phrase' => $searchedPhrase,
            'lemmatize' => $lemmatize,
            'lemmata' => $lemmata,
            'lang' => $lang,
            'corpus' => $corpus,
            'keywordDistance' => $keywordDistance,
            'tokensForQuery' => $tokensForQuery,
            'query' => $query->hits,
            'queryPage' => $query->page,
            'queryFinished' => $query->queryFinished,
            'serverTime' => $now,
            'status' => $status]);
    }

    /**
     * returns the lemmata for all the words in a given phrase, gets them either from cache or runs the lemmatizer and caches them
     * @param string $searchedPhrase
     * @param string $lang
     * @return array
     * @throws ItemNotInCacheException
     */
    private function getLemmata(string $searchedPhrase, string $lang): array
    {

        // Lemmatization can be slow, so we cache it as much as possible
        $searchTokens = explode(' ', $searchedPhrase);
        $tokensToLemmatize = [];
        $tokensForQuery = [];

        foreach ($searchTokens as $token) { // Try to get lemmata
            $cacheKey = $this->getLemmaCacheKey($token);
            if ($this->cache->isInCache($cacheKey)) {
                $lemma = explode(" ", $this->cache->get($cacheKey));
                foreach ($lemma as $complexLemmaPart) {
                    $tokensForQuery[] = $complexLemmaPart;
                }
                $this->logger->debug("Lemma for queried token '$token' already cached with cache key $cacheKey!");
            } else {
                $tokensToLemmatize[] = $token;
            }
        }
        if (count($tokensToLemmatize) > 0) { // Get lemmata from lemmatizer
            $this->logger->debug(count($tokensToLemmatize) . " token(s) not in cache, need to run lemmatizer", $tokensToLemmatize);
            $phrase = implode(' ', $tokensToLemmatize);
            $tokensAndLemmata = $this->lemmatizer->lemmatize($phrase, $lang);
            $lemmata = $tokensAndLemmata->lemmata;
            foreach ($lemmata as $i => $lemma) {
                $cacheKey = $this->getLemmaCacheKey($tokensToLemmatize[$i]);
                $this->cache->set($cacheKey, $lemma);
                $this->logger->debug("Cached lemma '$lemma' for token '$tokensToLemmatize[$i]' with cache key '$cacheKey'");

                $lemma = explode(" ", $lemma); // check if it is a complex lemma, e.g. article + noun in arabic/hebrew
                foreach ($lemma as $complexLemmaPart) {
                    $tokensForQuery[] = $complexLemmaPart;
                }
            }
        }

        foreach ($tokensForQuery as $i => $token) {
            if ($token === "") {
                unset($tokensForQuery[$i]);
            }
        }

        usort($tokensForQuery, function ($a, $b) {
            return strlen($b) - strlen($a);
        });

        return array_values($tokensForQuery);
    }

    /**
     * gets the name of a transcriptions- or editions-index relative to a given language
     * @param string $corpus
     * @param string $lang
     * @return string
     */
    private function getIndexName(string $corpus, string $lang): string
    {
        if ($lang != 'jrb') {
            $index_name = $corpus . '_' . $lang;
        } else {
            $index_name = $corpus . '_he';
        }

        return $index_name;
    }

    /**
     * returns the cache key for a given word
     * @param string $word
     * @return string
     */
    private function getLemmaCacheKey(string $word): string
    {
        return implode(':', [CacheKey::ApiSearchLemma . $word]);
    }

    /**
     * removes all spaces from a given string that are not single spaces between words
     * @param string $searchedPhrase
     * @return string
     */
    private function removeSpaces(string $searchedPhrase): string
    {
        $searchedPhrase = trim($searchedPhrase);
        // Reduce multiple spaces following each other anywhere in the keyword to one single space
        return preg_replace('!\s+!', ' ', $searchedPhrase);
    }

    /**
     * sorts an array of strings by length and moves words suffixes beginning with '*' to the end of the array
     * @param array $tokensForQuery
     * @return array
     */
    private function sortTokensForQuery(array $tokensForQuery): array
    {

        $suffixes = [];

        foreach ($tokensForQuery as $i => $token) {
            if (str_contains($token, "*")) {
                $suffixes[] = $token;
                unset($tokensForQuery[$i]);
            }
        }

        usort($tokensForQuery, function ($a, $b) {
            return strlen($b) - strlen($a);
        });

        if (count($tokensForQuery) === 0) {
            $tokensForQuery[] = "*";
        }

        return array_values(array_merge($tokensForQuery, $suffixes));
    }


    /**
     * @param SearchIndexManager $searchIndexManager
     * @param SystemMainDataCache $cache
     * @param string $whichIndex
     * @return bool
     */
    static public function updateDataCache(SearchIndexManager $searchIndexManager, SystemMainDataCache $cache, string $whichIndex): bool
    {
        if ($whichIndex === 'transcriptions') {
            $transcriptions = $searchIndexManager->getTranscribedDocuments();
            $transcribers = $searchIndexManager->getTranscriberNames();
            $cache->set(CacheKey::ApiSearchTranscriptions, serialize($transcriptions));
            // Empty person lists are not cached
            if ($transcribers !== []) {
                $cache->set(CacheKey::ApiSearchTranscribers, serialize($transcribers));
            }

        } else if ($whichIndex === 'editions') {
            $editions = $searchIndexManager->getEditionTitles();
            $editors = $searchIndexManager->getEditorNames();
            $cache->set(CacheKey::ApiSearchEditions, serialize($editions));
            // Empty person lists are not cached
            if ($editors !== []) {
                $cache->set(CacheKey::ApiSearchEditors, serialize($editors));
            }
        }

        return true;
    }

    private function getListResponse(Request $request, Response $response, string $cacheKey): Response
    {

        $sm = $this->searchManager;

        switch ($cacheKey) {
            case CacheKey::ApiSearchTranscriptions:
                $data = $sm->getTranscribedDocuments();
                $dataTitle = 'transcriptions';
                break;

            case CacheKey::ApiSearchEditions:
                $data = $sm->getEditionTitles();
                $dataTitle = 'editions';
                break;

            case CacheKey::ApiSearchTranscribers:
                $data = $sm->getTranscriberNames();
                $dataTitle = 'transcribers';
                break;

            case CacheKey::ApiSearchEditors:
                $data = $sm->getEditorNames();
                $dataTitle = 'editors';
                break;

            default:
                throw new RuntimeException("Unknown cache key: " . $cacheKey);
        }


        $responseData = [
            $dataTitle => $data,
            'serverTime' => TimeString::now(),
            'status' => 'OK'
        ];
        return $this->responseWithJson($response, $responseData);
    }

    /**
     * returns all transcription titles from the cache or the corresponding indices
     * @param Request $request
     * @param Response $response
     * @return Response
     *
     */
    public function getTranscriptionTitles(Request $request, Response $response): Response
    {
        $this->setApiCallName(self::CLASS_NAME . ':' . __FUNCTION__);
        return $this->getListResponse($request, $response, CacheKey::ApiSearchTranscriptions);
    }

    /**
     * returns all transcribers as id/name pairs from the cache or the corresponding indices
     * @param Request $request
     * @param Response $response
     * @return Response
     */
    public function getTranscriberNames(Request $request, Response $response): Response
    {
        $this->setApiCallName(self::CLASS_NAME . ':' . __FUNCTION__);
        return $this->getListResponse($request, $response, CacheKey::ApiSearchTranscribers);
    }

    /**
     * returns all edition titles from the cache or the corresponding indices
     * @param Request $request
     * @param Response $response
     * @return Response
     */
    public function getEditionTitles(Request $request, Response $response): Response
    {
        $this->setApiCallName(self::CLASS_NAME . ':' . __FUNCTION__);
        return $this->getListResponse($request, $response, CacheKey::ApiSearchEditions);
    }

    /**
     * Returns all tags from the tags index, incl. data about tagged entity IDs and lemmata.
     */
    public function getTags(Request $request, Response $response): Response
    {
        $this->setApiCallName(self::CLASS_NAME . ':' . __FUNCTION__);

        $queryParams = $request->getQueryParams();
        $scope = $queryParams['scope'] ?? 'system';
        if (!is_string($scope) || !in_array($scope, ['system', 'user'], true)) {
            return $this->responseWithJson($response, [
                'tags' => [],
                'serverTime' => TimeString::now(),
                'status' => 'Invalid tag scope',
                'errorData' => 'Scope must be either system or user.',
            ], HttpStatus::BAD_REQUEST);
        }

        $tagPrefix = $scope === 'system' ? 'system:' : $this->apiUserId . ':';

        try {
            $tags = $this->searchManager->getIndexedTags($tagPrefix);
        } catch (SearchManagerException $e) {
            return $this->responseWithJson($response, [
                'tags' => [],
                'serverTime' => TimeString::now(),
                'status' => 'Typesense query problem',
                'errorData' => $e->getMessage(),
            ], HttpStatus::INTERNAL_SERVER_ERROR);
        }

        return $this->responseWithJson($response, [
            'tags' => $tags,
            'serverTime' => TimeString::now(),
            'status' => 'OK',
        ]);
    }

    /**
     * returns all editors as id/name pairs from the cache or the corresponding indices
     * @param Request $request
     * @param Response $response
     * @return Response
     */
    public function getEditorNames(Request $request, Response $response): Response
    {
        $this->setApiCallName(self::CLASS_NAME . ':' . __FUNCTION__);
        return $this->getListResponse($request, $response, CacheKey::ApiSearchEditors);
    }

}