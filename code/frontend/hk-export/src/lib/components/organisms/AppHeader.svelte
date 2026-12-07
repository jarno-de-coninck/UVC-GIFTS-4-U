<header class="app-header">
  <div class="inner">
    <div class="brand">
      <span class="logo">
        <b>GIFTS-4-U</b><i>HK EXPORT</i>
      </span>
      <nav aria-label="Primary">
        <span class="nav-link active" aria-current="page">Restock orders</span>
      </nav>
    </div>
  </div>
</header>

<style>
  .app-header {
    background: var(--page);
    border-bottom: 2px solid var(--ink);
  }

  .inner {
    max-width: 1200px;
    margin: 0 auto;
    padding: 12px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 24px;
    flex-wrap: wrap;
  }

  .logo {
    display: inline-flex;
    font-family: 'Archivo Black', sans-serif;
    font-size: 14px;
    border: 2px solid var(--ink);
    box-shadow: 3px 3px 0 var(--ink);
  }

  .logo b {
    padding: 5px 10px;
    font-weight: 400;
    background: var(--ink);
    color: #fff;
  }

  .logo i {
    padding: 5px 10px;
    font-style: normal;
    background: var(--yellow);
    color: var(--ink);
  }

  .nav-link {
    font-weight: 600;
    padding: 4px 6px;
    border-bottom: 4px solid transparent;
  }

  .nav-link.active {
    border-color: var(--ink);
  }
</style>
