/** 见 public/boot.js */
declare global { interface Window { omBoot?: { stuck: () => void; ok: () => void } } }
/** 是不是文件没下载成功。各家浏览器说法不同 */
export const unloaded = (why: string) => /fetch|dynamically imported|module script failed|load failed|networkerror|preload css/i.test(why);
export const stuck = () => window.omBoot?.stuck();
export const booted = () => window.omBoot?.ok();
