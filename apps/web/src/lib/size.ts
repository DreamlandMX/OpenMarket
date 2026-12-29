/** 字节数写成好读的，例如 16 MB、2.4 GB */
export const sizeText = (n: number) => { const mb = n / 1e6, [v, unit] = mb >= 1000 ? [mb / 1000, 'GB'] : [mb, 'MB']; return n > 0 && mb < 0.1 ? '< 0.1 MB' : `${v >= 10 ? Math.round(v) : Number(v.toFixed(1))} ${unit}`; };
