/** 数据文件夹占了多少字节。total 是真实大小，bars 和 kept 是按根数估的 */
export interface DiskUse { total: number; /** 能重新下载的 K 线 */ bars: number; /** 交易所不再提供的 K 线，清理时留着 */ kept: number }
export interface DiskFreed extends DiskUse { freed: number }
