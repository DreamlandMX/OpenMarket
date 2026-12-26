import { Icon } from './Icon.tsx';

export const Check = ({ on, name, off, why, onClick }: { on: boolean; name: string; off?: boolean; /** 不能点的原因 */ why?: string; onClick: () => void }) => <div className="item"><button type="button" role="checkbox" aria-checked={on} disabled={off} title={off ? why : undefined} onClick={onClick}><i className="ckb">{on && <Icon name="check" />}</i><span>{name}</span></button></div>;
