<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Migrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Install migration of the SurveyJS plugin: its one own table, `surveys` (the
 * definition drafts, the published live copy and the deleted mark of a survey).
 * Versions live in the core revision journal, responses and uploads in the core
 * data store.
 *
 * Nothing is written to core catalogue tables here (rule 7.8): styles, fields,
 * permissions, lookups and API routes are declared in `plugin.json` and written
 * by the host (`PluginCatalogueSynchronizer`, `PluginApiRouteSynchronizer`).
 */
final class Version20260522063620 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'tpfwb-pl-survey_js install: the plugin-owned table surveys.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE surveys (
                id INT AUTO_INCREMENT NOT NULL,
                survey_id VARCHAR(100) NOT NULL,
                name VARCHAR(255) NOT NULL,
                theme_code VARCHAR(64) DEFAULT NULL,
                archived TINYINT(1) NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                updated_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                draft_definition JSON DEFAULT NULL,
                draft_definition_sha256 VARCHAR(64) DEFAULT NULL,
                draft_updated_at DATETIME DEFAULT NULL COMMENT '(DC2Type:datetime_immutable)',
                draft_updated_by_user_id INT DEFAULT NULL,
                published_definition JSON DEFAULT NULL,
                published_version INT DEFAULT NULL,
                deleted_at DATETIME DEFAULT NULL COMMENT '(DC2Type:datetime_immutable)',
                deleted_data_table_id INT DEFAULT NULL,
                UNIQUE INDEX uq_surveys_survey_id (survey_id),
                INDEX idx_surveys_survey_id (survey_id),
                INDEX idx_surveys_draft_updated_at (draft_updated_at),
                CONSTRAINT pk_surveys PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 ENGINE = InnoDB
        SQL);
    }

    public function down(Schema $schema): void
    {
        // Only the plugin's own table: the catalogue rows are core rows,
        // which the host removes by `id_plugins` on uninstall and purge.
        $this->addSql('DROP TABLE IF EXISTS surveys');
    }
}
