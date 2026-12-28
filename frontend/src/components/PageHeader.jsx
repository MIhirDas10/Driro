import { useEffect } from 'react';

export function PageHeader({ title, children, actions }) {
  useEffect(() => {
    document.title = `${title} | Driro`;
  }, [title]);
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {children && <div className="page-intro">{children}</div>}
      </div>
      {actions}
    </header>
  );
}
