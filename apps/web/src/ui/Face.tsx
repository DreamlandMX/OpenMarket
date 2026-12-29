import type { ReactNode } from 'react';
import { INKS, type FacePic, type Me } from '@om/shared';

/** 自带的图案，自己画的，都在 24 格里。实心的填色，线条的描边 */
const line = (d: string) => <path d={d} fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" />, fill = (d: string) => <path d={d} fill="currentColor" stroke="none" />, dot = (x: number, y: number, r = 1.1, dark = true) => <circle cx={x} cy={y} r={r} stroke="none" fill={dark ? 'var(--under)' : 'currentColor'} />;
const PICS: Record<FacePic, ReactNode> = {
  candles: <>{line('M7 5v14M12 3.500v13M17 7v13')}{fill('M5 9h4v7H5zM10 6h4v6h-4zM15 10h4v6h-4z')}</>,
  mountain: <>{fill('M2.500 19 9 7.500l3.600 6.200 2-3.200L21.500 19z')}{dot(17.2, 6.2, 1.9, false)}</>,
  wave: line('M3 9c2.200-2.600 4.300-2.600 6 0s3.800 2.600 6 0 4-2.600 6 0M3 15c2.200-2.600 4.300-2.600 6 0s3.800 2.600 6 0 4-2.600 6 0'),
  sun: <>{dot(12, 12, 4.2, false)}{line('M12 3v1.800M12 19.200V21M3 12h1.800M19.200 12H21M5.600 5.600l1.300 1.300M17.100 17.100l1.300 1.300M5.600 18.400l1.300-1.300M17.100 6.900l1.300-1.300')}</>,
  moon: fill('M19.500 14.600A8.200 8.200 0 0 1 9.400 4.500a8.200 8.200 0 1 0 10.100 10.100z'),
  star: fill('m12 3.200 2.700 5.600 6.100.800-4.500 4.200 1.100 6.100L12 16.900l-5.400 3 1.100-6.100-4.500-4.200 6.100-.800z'),
  leaf: <>{fill('M19.500 4.500C10 4.500 5 8.500 5 14c0 1.700.600 3.200 1.500 4.300C16 19.500 20.500 13.500 19.500 4.500z')}<path d="M4 20.500C7 15.500 10.500 12 15 9.500" fill="none" stroke="var(--under)" strokeWidth="1.500" strokeLinecap="round" />{line('M4 20.500l2.300-3.200')}</>,
  cat: <>{fill('M4.500 4.500 9 7.300a11 11 0 0 1 6 0l4.500-2.800v8.700c0 4-3.300 6.800-7.500 6.800s-7.500-2.800-7.500-6.800z')}{dot(9, 12.5)}{dot(15, 12.5)}<path d="M10.500 15.700c.500.700 1 .700 1.500 0 .500.700 1 .700 1.500 0" fill="none" stroke="var(--under)" strokeWidth="1.200" strokeLinecap="round" /></>,
  whale: <>{fill('M2.500 12.500C2.500 9.500 5.500 8 9 8c4.500 0 6.300 3.800 9 3.800.900 0 1.500-.700 1.500-1.600C18 10 17 8.800 17 7c1.600 0 2.700.500 3.200 1.400C20.700 7.500 21.800 7 23 7c0 2-1 3.200-2.300 3.300.300 5.200-3.700 8.200-9.200 8.200-5.500 0-9-2.500-9-6z')}{dot(7, 12.3)}</>,
  bull: <>{line('M3.500 5c0 3 1.700 4.500 4.500 4.500M20.500 5c0 3-1.700 4.500-4.500 4.500')}{fill('M7.500 8.500h9l.700 4c0 1.500-.900 2.300-1.400 3.500-.500 2.700-1.800 4-3.800 4s-3.300-1.300-3.800-4c-.500-1.200-1.400-2-1.400-3.500z')}{dot(9.6, 12)}{dot(14.4, 12)}{dot(10.9, 17, .7)}{dot(13.1, 17, .7)}</>,
  bear: <>{dot(6.500, 7, 2.6, false)}{dot(17.500, 7, 2.6, false)}{fill('M12 5c4.600 0 7.700 3.100 7.700 7.300S16.600 20 12 20s-7.700-3.500-7.700-7.700S7.400 5 12 5z')}{dot(9, 11.2)}{dot(15, 11.2)}<ellipse cx="12" cy="15" rx="2" ry="1.400" fill="var(--under)" stroke="none" /></>,
  rocket: <>{fill('M12 2.500c3 2.300 4.300 5.300 4.300 8.500 0 2-.400 3.700-1.100 5.200H8.800C8.100 14.700 7.700 13 7.700 11c0-3.200 1.300-6.200 4.300-8.500zM7 12.500 4.500 15.800v3L8 17zM17 12.500l2.500 3.300v3L16 17z')}{dot(12, 9.5, 1.8)}{line('M12 18.500v2.500')}</>,
};

/** 圆头像。选过的图案或照片；没选时写名字的第一个字，名字也没有就画一个人 */
export function Face({ me: { name, face }, size = 36 }: { me: Me; size?: number }) {
  const box = { width: size, height: size };
  if (face && 'photo' in face) return <img className="face" style={box} src={face.photo} alt="" draggable={false} />;
  if (face) return <span className="face" style={{ ...box, '--under': INKS[face.ink], background: INKS[face.ink] } as object} aria-hidden="true"><svg viewBox="0 0 24 24">{PICS[face.pic]}</svg></span>;
  const first = [...name][0]; return <span className="face none" style={{ ...box, fontSize: size * .45 }} aria-hidden="true">{first ? first.toUpperCase() : <svg viewBox="0 0 24 24">{dot(12, 9, 3.6, false)}{fill('M4.800 19.500c.600-4 3.400-6 7.200-6s6.600 2 7.200 6z')}</svg>}</span>;
}
