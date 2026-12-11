import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  calculateHostedImageCost,
  calculateHostedTopazVideoCost,
  calculateHostedVeoCost,
  createHostedImageTask,
  getHostedSunoMusicTask,
} from '../../functions/lib/kieai';
import { buildHostedMarketImageInput } from '../../functions/lib/hostedImageModels';
import { normalizeHostedKieChatRequest, runHostedKieChatCompletion } from '../../functions/lib/providers/kieChat';
import type { Env } from '../../functions/lib/env';
import { resolveKieChatModelId } from '../../src/services/kieAi/chatModels';
import { isKieImageSizeRatioAllowed } from '../../src/services/kieAi/imageModels';
import { migrateRetiredKieProviderId, migrateRetiredKieSettings } from '../../src/services/kieAi/retiredModels';
import { normalizeSunoModelId } from '../../src/services/sunoContracts';
import { getFlashBoardPriceEstimate, getFlashBoardPriceQuote } from '../../src/services/flashboard/FlashBoardPricing';
import { FLASHBOARD_CHAT_MODEL_OPTIONS } from '../../src/services/flashboard/FlashBoardChatConfig';
import { buildFlashBoardChatModelFallback } from '../../src/components/panels/flashboard/FlashBoardChatOptionsPlanner';
import { getCatalogEntries } from '../../src/services/flashboard/FlashBoardModelCatalog';

const env = { KIEAI_API_KEY: 'kie_test_key' } as Partial<Env> as Env;

function mockCreateTask(taskId = 'task_1') {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    code: 200,
    data: { taskId },
    msg: 'success',
  }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Kie.ai model update (prices and docs checked 2026-12-11, not called for real)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('prices', () => {
    it('charges each image model its own Kie price instead of the Nano Banana 2 fallback', () => {
      expect(calculateHostedImageCost('nano-banana-pro', '1K')).toBe(108);
      expect(calculateHostedImageCost('nano-banana-pro', '4K')).toBe(144);
      expect(calculateHostedImageCost('nano-banana-3', '8K')).toBe(108);
      expect(calculateHostedImageCost('nano-banana-2-lite', undefined)).toBe(24);
      expect(calculateHostedImageCost('gpt-image-2-6/economy-text-to-image', '1K')).toBe(30);
      expect(calculateHostedImageCost('flux-2/pro-text-to-image', '2K')).toBe(42);
      expect(calculateHostedImageCost('flux-3/klein-text-to-image', '1K')).toBe(10);
      expect(calculateHostedImageCost('flux-kontext-max', undefined)).toBe(60);
      expect(calculateHostedImageCost('recraft/crisp-upscale', undefined)).toBe(3);
      expect(calculateHostedImageCost('topaz/image-upscale', '4x')).toBe(120);
    });

    it('adds the per-input-image charge for Seedream 5.5 edits', () => {
      expect(calculateHostedImageCost('seedream/5-5-text-to-image', '2K')).toBe(38);
      expect(calculateHostedImageCost('seedream/5-5-image-to-image', '2K', 2)).toBe(56);
    });

    it('refuses image models and sizes without a verified price', () => {
      expect(calculateHostedImageCost('gpt-image-2-6-flare-text-to-image', '1K')).toBeNull();
      expect(calculateHostedImageCost('nano-banana-2', '8K')).toBeNull();
    });

    it('bills Veo 3.1 Lite per video and Topaz video per input second', () => {
      expect(calculateHostedVeoCost('720p')).toBe(180);
      expect(calculateHostedVeoCost('veo3_fast')).toBe(180);
      expect(calculateHostedVeoCost('4k')).toBe(900);
      expect(calculateHostedTopazVideoCost('2', 10)).toBe(480);
      expect(calculateHostedTopazVideoCost('4x', 9.2)).toBe(840);
    });

    it('shows the same hosted price in the editor that the server bills', () => {
      expect(getFlashBoardPriceEstimate({
        mode: '1080p',
        outputType: 'video',
        providerId: 'veo-3.1',
        service: 'cloud',
      })?.compactLabel).toBe('210 cr');
      expect(getFlashBoardPriceEstimate({
        imageSize: '4K',
        outputType: 'image',
        providerId: 'flux-2/pro-text-to-image',
        service: 'cloud',
      })?.compactLabel).toBe('42 cr');
      expect(getFlashBoardPriceQuote({
        imageSize: '2K',
        outputType: 'image',
        providerId: 'nano-banana-pro',
        service: 'cloud',
      })).toMatchObject({ amount: 108, unit: 'hosted-credit' });
      expect(getFlashBoardPriceEstimate({
        mode: '2',
        outputType: 'video',
        providerId: 'topaz/video-upscale',
        service: 'cloud',
      })).toBeNull();
    });
  });

  describe('request shapes', () => {
    it('caps Flux 2 at 2K and turns off its NSFW checker', () => {
      expect(buildHostedMarketImageInput({
        aspectRatio: '16:9',
        prompt: 'A lighthouse',
        provider: 'flux-2/pro-text-to-image',
        resolution: '4K',
      }, [])).toMatchObject({
        aspect_ratio: '16:9',
        nsfw_checker: false,
        prompt: 'A lighthouse',
        resolution: '2K',
      });
    });

    it('sends at most the documented number of Nano Banana references', () => {
      const refs = Array.from({ length: 14 }, (_, index) => `https://cdn.example.com/${index}.png`);
      const nb2 = buildHostedMarketImageInput({ prompt: 'x', provider: 'nano-banana-2' }, refs);
      const pro = buildHostedMarketImageInput({ prompt: 'x', provider: 'nano-banana-pro' }, refs);
      expect((nb2.image_input as string[]).length).toBe(10);
      expect((pro.image_input as string[]).length).toBe(8);
    });

    it('sends the GPT Image 2.5 background only at 1K', () => {
      const base = { background: 'transparent' as const, prompt: 'x', provider: 'gpt-image-2-5-flare-text-to-image' };
      expect(buildHostedMarketImageInput({ ...base, resolution: '1K' }, [])).toHaveProperty('background', 'transparent');
      expect(buildHostedMarketImageInput({ ...base, resolution: '2K' }, [])).not.toHaveProperty('background');
    });

    it('builds Seedream 5.5 edits with size, image_urls and fixed options', () => {
      expect(buildHostedMarketImageInput({
        aspectRatio: 'auto',
        prompt: 'Make it night',
        provider: 'seedream/5-5-image-to-image',
        resolution: '3K',
      }, ['https://cdn.example.com/a.png'])).toMatchObject({
        image_urls: ['https://cdn.example.com/a.png'],
        nsfw_checker: false,
        output_format: 'png',
        size: '3K',
      });
    });

    it('filters size and ratio pairs Kie rejects', () => {
      expect(isKieImageSizeRatioAllowed('gpt-image-2-text-to-image', '2K', '5:4')).toBe(false);
      expect(isKieImageSizeRatioAllowed('gpt-image-2-text-to-image', '1K', '5:4')).toBe(true);
      expect(isKieImageSizeRatioAllowed('seedream/5-5-image-to-image', '3K', 'auto')).toBe(false);
    });

    it('posts new image models as Market tasks', async () => {
      const fetchMock = mockCreateTask('nb3_task');
      await expect(createHostedImageTask(env, {
        aspectRatio: '1:1',
        prompt: 'A red chair',
        provider: 'nano-banana-3',
        resolution: '8K',
      })).resolves.toEqual({ taskId: 'nb3_task' });
      expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.kie.ai/api/v1/jobs/createTask');
      expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toMatchObject({
        input: { aspect_ratio: '1:1', prompt: 'A red chair', resolution: '8K' },
        model: 'nano-banana-3',
      });
    });

    it('reads Suno V6 Market results from recordInfo', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        code: 200,
        data: {
          resultJson: JSON.stringify({
            data: [{ audio_url: 'https://cdn.example.com/song.mp3', duration: 120, id: 'track_1', title: 'Song' }],
          }),
          state: 'success',
          taskId: 'suno_1',
        },
        msg: 'success',
      }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const task = await getHostedSunoMusicTask(env, 'market:suno_1');
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/v1/jobs/recordInfo?taskId=suno_1');
      expect(task.status).toBe('completed');
    });
  });

  describe('retired models', () => {
    it('moves saved Runway, Veo, Flux 2 and Suno settings to their successors', () => {
      expect(migrateRetiredKieProviderId('runway-video')).toBe('veo-3.1');
      expect(migrateRetiredKieSettings('veo-3.1', { mode: 'veo3_fast' })).toEqual({ mode: '720p' });
      expect(migrateRetiredKieSettings('flux-2/pro-image-to-image', { imageSize: '4K' })).toEqual({ imageSize: '2K' });
      expect(migrateRetiredKieSettings('suno-music', { version: 'V5_5' })).toEqual({ version: 'V6' });
      expect(migrateRetiredKieSettings('nano-banana-2', { imageSize: '4K', mode: 'x' })).toEqual({ imageSize: '4K', mode: 'x' });
      expect(normalizeSunoModelId('V4_5PLUS')).toBe('V6');
    });

    it('removes Runway from the picker but keeps the model list current', () => {
      const ids = getCatalogEntries().map((entry) => entry.providerId);
      expect(ids).not.toContain('runway-video');
      expect(ids).toEqual(expect.arrayContaining([
        'nano-banana-3',
        'nano-banana-2-1',
        'nano-banana-2-lite',
        'gpt-image-2-6/economy-text-to-image',
        'flux-3/klein-text-to-image',
        'seedream/5-5-image-to-image',
        'bytedance/seedance-2-5-flash',
        'bytedance/seedance-2-mini',
      ]));
    });

    it('resolves retired chat models to their successors on server and client', () => {
      expect(resolveKieChatModelId('gpt-5-5')).toBe('gpt-6-1-sol');
      expect(resolveKieChatModelId('claude-opus-4-8')).toBe('claude-opus-5-5');
      expect(buildFlashBoardChatModelFallback({
        chatModel: 'claude-sonnet-5',
        chatModelOptions: FLASHBOARD_CHAT_MODEL_OPTIONS.kie,
      })).toBe('claude-sonnet-5-5');
      expect(buildFlashBoardChatModelFallback({
        chatModel: 'unknown-model',
        chatModelOptions: FLASHBOARD_CHAT_MODEL_OPTIONS.kie,
      })).toBe(FLASHBOARD_CHAT_MODEL_OPTIONS.kie[0]?.id);
      expect(normalizeHostedKieChatRequest({
        messages: [{ content: 'hi', role: 'user' }],
        model: 'claude-opus-4-8',
      })).toMatchObject({ model: 'claude-opus-5-5', protocol: 'claude-messages' });
    });

    it('offers Claude 5.5, GPT 6.x and Grok 4.7 in the chat picker', () => {
      const ids = FLASHBOARD_CHAT_MODEL_OPTIONS.kie.map((option) => option.id);
      expect(ids).toEqual(expect.arrayContaining([
        'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5',
        'gpt-6-1-terra', 'gpt-6-1-sol', 'gpt-6-2-sol', 'gpt-6-2-astra', 'grok-4-7',
      ]));
      expect(ids).not.toContain('gpt-5-5');
    });

    it('routes Grok to its own endpoint and surfaces errors Kie returns with HTTP 200', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        code: 410,
        msg: 'This model has been retired.',
      }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      const request = normalizeHostedKieChatRequest({
        input: [{ content: 'hi', role: 'user' }],
        model: 'grok-4-7',
      });
      expect(request).not.toBeNull();
      await expect(runHostedKieChatCompletion(env, request!)).rejects.toThrow('This model has been retired.');
      expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.kie.ai/grok/v1/responses');
    });
  });
});
