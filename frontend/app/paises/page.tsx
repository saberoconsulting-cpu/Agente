import { hubRoute } from '@/lib/landing-route';

const route = hubRoute('pais');
export const metadata = route.metadata;
export const revalidate = 300;
export default route.Page;
