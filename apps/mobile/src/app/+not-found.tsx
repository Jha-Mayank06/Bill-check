import { Redirect } from 'expo-router';

// Unknown address (e.g. an old link, or a web preview's own path): go to the start.
export default function NotFound() {
  return <Redirect href="/" />;
}
