import { index, route } from '@react-router/dev/routes';

// Ids kept from the Remix route config, so the manifest keys and scripts stay the same
export default [
  index('routes/home/route.js', { id: 'routes/home' }),
  route('demo/:id', 'routes/demo.$id.jsx', { id: 'routes/demo.$id' }),
  route('*', 'routes/$.jsx', { id: 'routes/$' }),
];
