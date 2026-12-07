import { landingRoute } from '@/lib/landing-route';

const route = landingRoute('sector');
export const dynamicParams = false;
export const revalidate = 300;
export const generateStaticParams = route.generateStaticParams;
export const generateMetadata = route.generateMetadata;
export default route.Page;
