export const KLING_3_PROVIDER_ID = 'kling-3.0';
export const KLING_3_MODES = ['std', 'pro', '4K'];
export const KLING_3_DURATIONS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
export const KLING_3_ASPECT_RATIOS = ['16:9', '9:16', '1:1'];

export const SEEDANCE_2_PROVIDER_ID = 'bytedance/seedance-2';
export const SEEDANCE_2_FAST_PROVIDER_ID = 'bytedance/seedance-2-fast';
export const SEEDANCE_2_ASPECT_RATIOS = ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'];
export const SEEDANCE_2_DURATIONS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
export const SEEDANCE_2_MINI_PROVIDER_ID = 'bytedance/seedance-2-mini';
export const SEEDANCE_2_5_PROVIDER_ID = 'bytedance/seedance-2-5';
export const SEEDANCE_2_5_FLASH_PROVIDER_ID = 'bytedance/seedance-2-5-flash';
export const SEEDANCE_2_5_ASPECT_RATIOS = [...SEEDANCE_2_ASPECT_RATIOS, 'adaptive'];
export const SEEDANCE_2_5_DURATIONS = Array.from({ length: 27 }, (_, index) => index + 4);

export const FLUX_KONTEXT_PRO_PROVIDER_ID = 'flux-kontext-pro';
export const FLUX_KONTEXT_MAX_PROVIDER_ID = 'flux-kontext-max';
export const RECRAFT_REMOVE_BACKGROUND_PROVIDER_ID = 'recraft/remove-background';
export const RECRAFT_CRISP_UPSCALE_PROVIDER_ID = 'recraft/crisp-upscale';
export const TOPAZ_IMAGE_UPSCALE_PROVIDER_ID = 'topaz/image-upscale';
export const TOPAZ_VIDEO_UPSCALE_PROVIDER_ID = 'topaz/video-upscale';
export const VEO_3_1_PROVIDER_ID = 'veo-3.1';
/** Kie retired veo3_fast and veo3 on 2026-12-09; only the Lite tier remains. */
export const VEO_3_1_MODEL = 'veo3_lite';
export const VEO_3_1_RESOLUTIONS = ['720p', '1080p', '4k'];
export const VEO_3_1_ASPECT_RATIOS = ['16:9', '9:16'];
/** Runway was removed from Kie.ai (requests answer code 410). Kept only so old projects load. */
export const RUNWAY_VIDEO_PROVIDER_ID = 'runway-video';
export const RUNWAY_ASPECT_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4'];
