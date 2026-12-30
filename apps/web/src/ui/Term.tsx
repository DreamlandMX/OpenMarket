import { useState } from 'react';
import { termOf } from '../lib/terms.ts';

/** 一个名词，点一下在下面写出解释，再点收起。鼠标停上去也能看。没有解释的就是普通的字 */
export function useTerm(name: string, key = name) {
  const [open, setOpen] = useState(false), note = termOf(key);
  return { label: note ? <button type="button" className="term" aria-expanded={open} title={note} onClick={() => setOpen(!open)}>{name}</button> : <>{name}</>, note: open && note ? <p className="termnote" role="note">{note}</p> : null };
}
