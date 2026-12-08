/** The global the bundle assigns: `window.Tenki`. Plain functions, no framework. */
export type SceneKind =
  | 'clear-day' | 'clear-night' | 'partly-day' | 'partly-night' | 'cloudy' | 'fog'
  | 'drizzle' | 'rain' | 'sleet' | 'snow' | 'thunder';

export type ThemeId = 'abyss' | 'torii' | 'fuji' | 'cyberpunk' | 'synthwave' | 'aurora' | 'yukiguni' | 'ember' | 'pixel' | 'phosphor' | 'daybreak' | 'sakura' | 'momiji' | 'sumi';

export interface ConditionSceneProps {
  /** Pixel size of the square scene. Default 96. Use 96 for the hero, 28 in lists. */
  size?: number;
  /** Localized condition name for screen readers. Omit when the name is printed beside the scene. */
  label?: string;
  /** Freeze the loop. Set it on every scene except the hero. */
  still?: boolean;
}

export interface Tenki {
  /** SVG markup for one condition. */
  scene(kind: SceneKind, props?: ConditionSceneProps): string;
  /** Maps Open-Meteo `weather_code` (WMO) and `is_day` to a scene kind. */
  kind(wmoCode: number, isDay?: boolean | 0 | 1): SceneKind;
  /** Fills every `[data-tk-scene]` element under `root` (attributes: data-size, data-still, data-label). */
  mount(root?: ParentNode): void;
  /** Sets `data-theme` on the document element. */
  setTheme(id: ThemeId): void;
  kinds: SceneKind[];
  themes: ThemeId[];
}

declare global { interface Window { Tenki: Tenki } }
