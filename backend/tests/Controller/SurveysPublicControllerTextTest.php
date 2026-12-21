<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Controller;

use App\Entity\Page;
use App\Plugin\Data\PluginDataTableInterface;
use App\Plugin\Data\PluginRecordFilesInterface;
use App\Plugin\Resource\PluginResourceServiceInterface;
use App\Service\CMS\Effective\PublicSectionScope;
use App\Service\Core\ApiResponseFormatter;
use Doctrine\ORM\EntityManagerInterface;
use Humdek\SurveyJsBundle\Controller\Api\V1\SurveysPublicController;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Exception\SurveySubmissionRejectedException;
use Humdek\SurveyJsBundle\Http\SurveyJsReplies;
use Humdek\SurveyJsBundle\Http\SurveyJsRequestContext;
use Humdek\SurveyJsBundle\Repository\SurveyRepository;
use Humdek\SurveyJsBundle\Service\SignedFileUrlService;
use Humdek\SurveyJsBundle\Service\SurveyAccessService;
use Humdek\SurveyJsBundle\Service\SurveyAnswerNormalizer;
use Humdek\SurveyJsBundle\Service\SurveyFileAnswers;
use Humdek\SurveyJsBundle\Service\SurveyHistory;
use Humdek\SurveyJsBundle\Service\SurveyJsApi;
use Humdek\SurveyJsBundle\Service\SurveyJsHtmlSanitizer;
use Humdek\SurveyJsBundle\Service\SurveyJsLicense;
use Humdek\SurveyJsBundle\Service\SurveyParticipantVersion;
use Humdek\SurveyJsBundle\Service\SurveyResponseDraftService;
use Humdek\SurveyJsBundle\Service\SurveyResponseService;
use Humdek\SurveyJsBundle\Service\SurveyResponseStore;
use Humdek\SurveyJsBundle\Service\SurveySectionResolver;
use Humdek\SurveyJsBundle\Service\SurveySectionSettings;
use Humdek\SurveyJsBundle\Service\SurveyService;
use Humdek\SurveyJsBundle\Service\VisitorIdResolver;
use Humdek\SurveyJsBundle\Tests\Service\FakeJournal;
use Humdek\SurveyJsBundle\Tests\Service\FakeSettings;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;

/**
 * A public refusal answers the plugin's server text (P7-A1).
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveysPublicControllerTextTest extends TestCase
{
    private RequestStack $stack;

    protected function setUp(): void
    {
        $this->stack = new RequestStack();
    }

    public function testNotOpenAnswersTheText(): void
    {
        $store = $this->createMock(SurveyResponseStore::class);
        $store->expects(self::never())->method('save');

        $now = new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
        $start = $now->modify('+2 hours')->format('H:i');
        $end = $now->modify('+3 hours')->format('H:i');

        $reply = $this->controller($store, $start, $end)->submit('12', $this->post([
            'answers' => ['q1' => 'yes'],
        ]));

        self::assertSame(409, $reply->getStatusCode());
        $body = json_decode((string) $reply->getContent(), true);
        self::assertIsArray($body);
        self::assertSame(SurveySubmissionRejectedException::REASON_NOT_ACTIVE, $body['error']);
        self::assertSame('The survey is not open now.', $body['message']);

        $manifest = json_decode((string) file_get_contents(dirname(__DIR__, 3) . '/plugin.json'), true);
        self::assertIsArray($manifest);
        $declared = null;
        foreach ($manifest['texts'] as $text) {
            if (($text['key'] ?? null) === 'server.not_active') {
                $declared = $text;
                break;
            }
        }
        self::assertIsArray($declared);
        self::assertSame('The survey is not open now.', $declared['default']);
        self::assertSame('server', $declared['audience']);
    }

    private function controller(SurveyResponseStore $store, string $start, string $end): SurveysPublicController
    {
        $survey = $this->survey();
        $repository = $this->createMock(SurveyRepository::class);
        $repository->method('findLive')->with(12)->willReturn($survey);

        $surveys = new SurveyService(
            $this->createMock(EntityManagerInterface::class),
            $repository,
            new SurveyHistory(new FakeJournal()),
            $this->createMock(PluginDataTableInterface::class),
            $this->createMock(SurveyAccessService::class),
        );

        $sections = $this->createMock(SurveySectionResolver::class);
        $sections->method('resolve')->willReturn($this->settings($start, $end));

        $access = $this->createMock(SurveyAccessService::class);
        $access->method('userId')->willReturn(7);

        $tables = $this->createMock(PluginDataTableInterface::class);
        $tables->method('findId')->willReturn(null);

        $responses = new SurveyResponseService(
            new SurveyAnswerNormalizer(new SurveyJsHtmlSanitizer()),
            $access,
            $store,
            new SurveyParticipantVersion(
                $this->createMock(PluginResourceServiceInterface::class),
                $tables,
                new SurveyHistory(new FakeJournal()),
            ),
        );

        $texts = $this->pluginTexts();
        $formatter = $this->createMock(ApiResponseFormatter::class);
        $formatter->method('formatSuccess')->willReturnCallback(
            static fn (mixed $data = null, ?string $schema = null, int $status = 200): JsonResponse => new JsonResponse(['data' => $data], $status),
        );
        $formatter->method('formatError')->willReturnCallback(
            static function (
                string $error,
                int $status = 400,
                mixed $data = null,
                ?array $validationErrors = null,
                array $meta = [],
                ?string $message = null,
                ?string $messageKey = null,
                array $messageParams = [],
            ) use ($texts): JsonResponse {
                $resolved = $message;
                if ($messageKey !== null) {
                    $short = str_starts_with($messageKey, SurveyJsReplies::TEXT_PREFIX)
                        ? substr($messageKey, strlen(SurveyJsReplies::TEXT_PREFIX))
                        : $messageKey;
                    $resolved = $texts[$short] ?? $messageKey;
                    foreach ($messageParams as $name => $value) {
                        $resolved = str_replace('{{' . $name . '}}', (string) $value, $resolved);
                    }
                }

                return new JsonResponse(['error' => $error, 'message' => $resolved], $status);
            },
        );

        $settings = FakeSettings::with(['license_key' => null, 'visitor_secret' => 'visitor', 'file_url_secret' => 'files']);
        $files = $this->createMock(PluginRecordFilesInterface::class);
        $files->method('isFileKey')->willReturn(false);
        $links = new SignedFileUrlService($settings);

        return new SurveysPublicController(
            new SurveyJsLicense($settings),
            $surveys,
            new SurveyJsReplies($formatter),
            new SurveyJsApi(),
            new SurveyJsRequestContext($this->stack),
            $responses,
            (new \ReflectionClass(SurveyResponseDraftService::class))->newInstanceWithoutConstructor(),
            $links,
            new SurveyFileAnswers($links, $files),
            $files,
            new SurveyParticipantVersion(
                $this->createMock(PluginResourceServiceInterface::class),
                $tables,
                new SurveyHistory(new FakeJournal()),
            ),
            $sections,
            $access,
            new VisitorIdResolver($settings),
            $store,
        );
    }

    /** @param array<string, mixed> $body */
    private function post(array $body): Request
    {
        $request = Request::create(
            '/submit',
            'POST',
            ['page_id' => '1', 'section_id' => '2'],
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            (string) json_encode($body),
        );
        $this->stack->push($request);

        return $request;
    }

    private function settings(string $start, string $end): SurveySectionSettings
    {
        return new SurveySectionSettings(
            new PublicSectionScope(new Page(), new \stdClass(), 2, []),
            1,
            [],
            new \DateTimeZone('UTC'),
            false,
            false,
            $start,
            $end,
            0,
            true,
            true,
            0,
            false,
            false,
            null,
            false,
            null,
            null,
        );
    }

    private function survey(): Survey
    {
        $survey = new Survey('Mood', 'SV_12');
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);
        $survey->setPublishedLiveCopy(1, ['pages' => [['name' => 'p1', 'elements' => [
            ['type' => 'text', 'name' => 'q1', 'title' => 'First'],
        ]]]]);

        return $survey;
    }

    /** @return array<string, string> */
    private function pluginTexts(): array
    {
        $manifest = json_decode((string) file_get_contents(dirname(__DIR__, 3) . '/plugin.json'), true);
        self::assertIsArray($manifest);
        $out = [];
        foreach ($manifest['texts'] as $text) {
            if (is_array($text) && is_string($text['key'] ?? null) && is_string($text['default'] ?? null)) {
                $out[$text['key']] = $text['default'];
            }
        }

        return $out;
    }
}
