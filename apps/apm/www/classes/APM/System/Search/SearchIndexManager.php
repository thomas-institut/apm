<?php

namespace APM\System\Search;

use APM\System\Document\PageInfo;
use APM\System\Search\Exception\SearchManagerException;

interface SearchIndexManager
{
    /**
     * Indexes the transcription of a column in the search engine.
     *
     * @param PageInfo $pageInfo
     * @param int $col
     * @param string $docTitle
     * @param string $transcriptionText
     * @param string $langCode
     * @param int $transcriberId Entity id of the transcriber
     * @param string $timeFrom
     * @return void
     * @throws SearchManagerException
     */
    public function indexTranscription(PageInfo $pageInfo, int $col,
                                       string   $docTitle, string $transcriptionText, string $langCode,
                                       int      $transcriberId, string $timeFrom): void;


    /**
     * @param int $tableId
     * @param string $chunk
     * @param string $title
     * @param string $langCode
     * @param string $editionText
     * @param int $editorId Entity id of the editor
     * @param string $timeFrom
     * @return void
     * @throws SearchManagerException
     */
    public function indexEdition(int    $tableId, string $chunk, string $title, string $langCode,
                                 string $editionText, int $editorId, string $timeFrom): void;

    /**
     * Returns the transcribers of all indexed transcriptions as id/name pairs, sorted by name.
     *
     * @return array<array{id: int, name: string}>
     */
    public function getTranscriberNames(): array;

    /**
     * Returns the editors of all indexed editions as id/name pairs, sorted by name.
     *
     * @return array<array{id: int, name: string}>
     */
    public function getEditorNames(): array;

    /**
     * Returns an array with the titles of all documents transcribed in
     * the system.
     *
     * @return string[]
     */
    public function getTranscribedDocuments(): array;

    /**
     * Returns an array with the titles of all the editions in the
     * system.
     *
     * @return string[]
     */
    public function getEditionTitles(): array;

    /**
     * Returns all indexed tags with their entity IDs and lemmata.
     *
     * @param string $tagPrefix
     * @return array<int, array{tag: string, entity_ids: int[], lemmata: array<int, array{lemma: string, table_id: int, chunk_id: int, from: int, to: int, title?: string, apparatus_type?: string}>}>
     * @throws SearchManagerException
     */
    public function getIndexedTags(string $tagPrefix): array;


    /**
     * Resets the search index.
     *
     * After running this method, the search index will be empty.
     *
     * @param IndexType $indexType
     * @return void
     */
    public function resetIndex(IndexType $indexType): void;


    /**
     * Deletes a transcription from the search index if it matches the given docId, pageNumber, column and timeFrom
     *
     * If timeFrom is null, the transcription will be deleted regardless of the timeFrom field.
     *
     * No error is thrown if the transcription does not exist in the search index.
     *
     * @param int $docId
     * @param int $pageNumber
     * @param int $column
     * @param string|null $timeFrom
     * @return void
     */
    public function deleteTranscriptionFromIndex(int $docId, int $pageNumber, int $column, ?string $timeFrom = null): void;

    /**
     * Deletes an edition from the search index if it matches the given tableId and timeFrom
     *
     * If timeFrom is null, the edition will be deleted regardless of the timeFrom field
     *
     * No error is thrown if the edition does not exist in the search index.
     *
     * @param int $tableId
     * @param string|null $timeFrom
     * @return void
     */
    public function deleteEditionFromIndex(int $tableId, ?string $timeFrom = null): void;


    /**
     * Updates an edition in the search index.
     *
     * Queries the system for the latest version of the edition and updates the index if the edition has been modified
     * since the last update. If the edition is not found in the search index, it creates a new entry.
     *
     * If $forceUpdate is true, the edition is updated even if there are no changes in the system.
     *
     * @param int $tableId
     * @param bool $forceUpdate
     * @return bool
     */
    public function updateEditionInIndex(int $tableId, bool $forceUpdate = false): bool;


    /**
     * Updates an edition in the search index.
     *
     * Checks the system for the latest version of the edition and update the index if the transcription has been
     * modified since the last update. If the transcription is not found in the search index, it creates a new entry.
     *
     * If $forceUpdate is true, the transcription is updated even if there are no changes in the system.
     *
     * Returns true if the transcription was not empty and needed an update, false otherwise.
     *
     * @param int $docId
     * @param int $pageNumber
     * @param int $column
     * @param bool $forceUpdate
     * @return bool
     */
    public function updateTranscriptionInIndex(int $docId, int $pageNumber, int $column, bool $forceUpdate = false): bool;


    /**
     * Deletes all tag occurrences for a collation table from the search index.
     *
     * @param int $tableId
     * @return void
     */
    public function deleteTagsFromIndex(int $tableId): void;


    /**
     * Updates tags for a collation table in the search index.
     *
     * @param int $tableId
     * @param bool $forceUpdate
     * @return bool
     */
    public function updateTagsInIndex(int $tableId, bool $forceUpdate = false): bool;


    /**
     * Compares the index with the system and updates the index if necessary.
     *
     * Performs up to $updateCountLimit updates. If $updateCountLimit is -1, all updates are performed.
     *
     * Returns the number of updates required for a complete update, the number of updates performed, and the
     * number of orphaned index entries deleted.
     *
     * @param IndexType $indexType
     * @param int $updateCountLimit
     * @return UpdateIndexResult
     */
    public function updateIndex(IndexType $indexType, int $updateCountLimit = -1): UpdateIndexResult;

    /**
     * Searches one token in the specified index.
     *
     * @param IndexType $indexType
     * @param string $lang
     * @param string $token
     * @param bool $lemmatize
     * @param int $page
     * @param string $docTitle
     * @param int $creatorId Entity id of the creator to filter by, 0 for no filter
     * @param int $pageSize
     * @return SearchQueryResult
     * @throws SearchManagerException
     */
    public function searchToken(IndexType $indexType, string $lang, string $token, bool $lemmatize, int $page,
                                string    $docTitle = '', int $creatorId = 0, int $pageSize = 100): SearchQueryResult;

}