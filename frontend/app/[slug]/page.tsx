import { landingRoute } from '@/lib/landing-route';

/** Solution pages live at the root (/agente-whatsapp-ia); any other single segment is a 404. */
const route = landingRoute('solucion');
export const dynamicParams = false;
export const revalidate = 300;
export const generateStaticParams = route.generateStaticParams;
export const generateMetadata = route.generateMetadata;
export default route.Page;
