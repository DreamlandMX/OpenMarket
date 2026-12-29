/* 自己的名字和头像。只是给自己的几台设备认的，不是账号，别人看不到 */
/** 自带的图案，画在 ui/Face.tsx 里 */
export const FACES = ['candles', 'mountain', 'wave', 'sun', 'moon', 'star', 'leaf', 'cat', 'whale', 'bull', 'bear', 'rocket'] as const;
export type FacePic = typeof FACES[number];
/** 图案的底色 */
export const INKS = { slate: '#4a5560', green: '#2b8a6a', blue: '#2f6fab', teal: '#23838c', amber: '#a87318', red: '#b84c46', brown: '#86614a' } as const;
export type FaceInk = keyof typeof INKS;
export type Face = { pic: FacePic; ink: FaceInk } | { /** 裁好的小照片，直接是图片内容 */ photo: string };
export interface Me { name: string; face: Face | null }
export const NOBODY: Me = { name: '', face: null };
/** 名字最多几个字；照片最多多长 */
export const MAX_NAME = 20, MAX_PHOTO = 80_000;
export const nameOk = (v: unknown): v is string => typeof v === 'string' && [...v].length <= MAX_NAME && v === v.trim() && !/\p{Cc}/u.test(v);
/** 随便输入的变成能存的：去掉两头的空白和看不见的字，太长就截短 */
export const tidyName = (v: string) => [...v.replace(/\p{Cc}/gu, ' ').trim()].slice(0, MAX_NAME).join('').trim();
export function faceOk(v: unknown): v is Face | null {
  if (v === null) return true; if (typeof v !== 'object' || Array.isArray(v)) return false; const f = v as Record<string, unknown>, keys = Object.keys(f).sort().join();
  return keys === 'photo' ? typeof f.photo === 'string' && f.photo.length <= MAX_PHOTO && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(f.photo) : keys === 'ink,pic' && FACES.includes(f.pic as FacePic) && Object.hasOwn(INKS, f.ink as string);
}
/** 只送改过的那一样 */
export const isMePatch = (v: unknown): v is Partial<Me> => { if (!v || typeof v !== 'object' || Array.isArray(v)) return false; const k = Object.keys(v), p = v as Partial<Me>; return k.length > 0 && k.every(x => x === 'name' || x === 'face') && (!('name' in v) || nameOk(p.name)) && (!('face' in v) || faceOk(p.face)); };
