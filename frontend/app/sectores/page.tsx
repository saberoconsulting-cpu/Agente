import { hubRoute } from '@/lib/landing-route';

const route = hubRoute('sector');
export const metadata = route.metadata;
export const revalidate = 300;
export default route.Page;
