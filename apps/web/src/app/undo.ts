/** 图下方那条能退回去的提示 */
export interface Undo { text: string; back: () => void; /** 出提示时撤销记录里有几步。之后只多了这一步时，退的就是它 */ mark?: number; /** 说的是刚关掉的标签页 */ tab?: true }
