import { Link } from 'react-router';
import { PageHeader } from '../components/PageHeader.jsx';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found">
        <p>The address may be wrong, or the page may have moved.</p>
      </PageHeader>
      <Link to="/" className="button button-primary">
        Find a doctor
      </Link>
    </>
  );
}
