import { BILLING_PLANS, getLowestPaidCreditEur } from './billingPlans';
import { estimateHostedElevenLabsSpeechCredits } from './elevenLabsService';
import {
  calculateHostedImageCost,
  calculateHostedSunoCost,
  calculateHostedVeoCost,
} from './kieAi/hostedCosts';
import {
  HOSTED_KIE_CREDIT_MULTIPLIER,
  KLING_3_CREDITS_PER_SECOND,
  SEEDANCE_CREDITS_PER_SECOND,
} from './kieAi/pricing';
import { t } from '../i18n';

export interface CloudAiPriceRow {
  category: string;
  credits: number;
  name: string;
  note: string;
  unit: string;
}

/** Per-second rates; a job is billed as the rounded-up total, so this shows one decimal. */
function perSecond(kieCredits: number): number {
  return Math.round(kieCredits * HOSTED_KIE_CREDIT_MULTIPLIER * 10) / 10;
}

function getHostedKlingCreditsPerSecond(mode: 'std' | 'pro', withAudio: boolean): number {
  const rate = KLING_3_CREDITS_PER_SECOND[mode];
  return perSecond(withAudio ? rate.audio ?? rate.normal : rate.normal);
}

function getHostedImageCredits(imageSize: '1K' | '2K' | '4K'): number {
  return calculateHostedImageCost('nano-banana-2', imageSize) ?? 0;
}

export const CLOUD_EUR_PER_CREDIT = getLowestPaidCreditEur();

export const CLOUD_PRICE_BASELINE_PLAN = BILLING_PLANS
  .filter((plan) => plan.priceEurMonthly > 0 && plan.credits > 0)
  .reduce((best, plan) => (
    plan.priceEurMonthly / plan.credits < best.priceEurMonthly / best.credits ? plan : best
  ));

export const CLOUD_AI_PRICE_ROWS: readonly CloudAiPriceRow[] = [
  {
    category: t('Video'),
    credits: getHostedKlingCreditsPerSecond('std', false),
    name: 'Kling 3.0 Standard',
    note: t('720p, no audio'),
    unit: t('sec'),
  },
  {
    category: t('Video'),
    credits: getHostedKlingCreditsPerSecond('std', true),
    name: 'Kling 3.0 Standard + Sound',
    note: t('720p, audio or multi-shot'),
    unit: t('sec'),
  },
  {
    category: t('Video'),
    credits: getHostedKlingCreditsPerSecond('pro', false),
    name: 'Kling 3.0 Pro',
    note: t('1080p, no audio'),
    unit: t('sec'),
  },
  {
    category: t('Video'),
    credits: getHostedKlingCreditsPerSecond('pro', true),
    name: 'Kling 3.0 Pro + Sound',
    note: t('1080p, audio or multi-shot'),
    unit: t('sec'),
  },
  {
    category: t('Video'),
    credits: perSecond(SEEDANCE_CREDITS_PER_SECOND['bytedance/seedance-2-5']['720p'].normal),
    name: 'Seedance 2.5',
    note: t('720p, sound included'),
    unit: t('sec'),
  },
  {
    category: t('Video'),
    credits: perSecond(SEEDANCE_CREDITS_PER_SECOND['bytedance/seedance-2-mini']['720p'].normal),
    name: 'Seedance 2.0 Mini',
    note: t('720p, sound included'),
    unit: t('sec'),
  },
  {
    category: t('Video'),
    credits: calculateHostedVeoCost('720p'),
    name: 'Veo 3.1 Lite',
    note: t('8-second video, 720p'),
    unit: t('video'),
  },
  {
    category: t('Image'),
    credits: getHostedImageCredits('1K'),
    name: 'Nano Banana 2 Cloud',
    note: t('1K image'),
    unit: t('image'),
  },
  {
    category: t('Image'),
    credits: getHostedImageCredits('2K'),
    name: 'Nano Banana 2 Cloud',
    note: t('2K image'),
    unit: t('image'),
  },
  {
    category: t('Image'),
    credits: getHostedImageCredits('4K'),
    name: 'Nano Banana 2 Cloud',
    note: t('4K image'),
    unit: t('image'),
  },
  {
    category: t('Music'),
    credits: calculateHostedSunoCost('music'),
    name: 'Suno V6',
    note: t('two song versions'),
    unit: t('request'),
  },
  {
    category: t('Speech'),
    credits: estimateHostedElevenLabsSpeechCredits('x'.repeat(1000), 'eleven_multilingual_v2').creditsRequired,
    name: 'ElevenLabs Cloud',
    note: t('default text-to-speech model'),
    unit: t('1K chars'),
  },
  {
    category: t('Speech'),
    credits: 6,
    name: 'OpenAI Whisper Cloud',
    note: t('signed-in transcription'),
    unit: t('min'),
  },
  {
    category: t('Chat'),
    credits: HOSTED_KIE_CREDIT_MULTIPLIER,
    name: t('Hosted Agent Chat'),
    note: t('exact cumulative Kie.ai usage'),
    unit: t('Kie credit'),
  },
];
