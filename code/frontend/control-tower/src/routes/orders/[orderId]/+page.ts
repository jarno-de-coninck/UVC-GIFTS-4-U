import type { PageLoad } from './$types';

// Passes the id to the page as a prop, so the page needs no SvelteKit imports and is easy to test
export const load: PageLoad = ({ params }) => ({ orderId: params.orderId });
