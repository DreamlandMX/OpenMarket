/** 人离开以后要收到提醒，还差什么 */
export const lackOf = (notice: string, watch: boolean): 'notice' | 'watch' | '' => notice !== 'granted' ? 'notice' : watch ? '' : 'watch';
