export type ProductView = 'dashboard' | 'analyse' | 'compare' | 'data' | 'ml-lab'
export type Navigate = (view: ProductView) => void
