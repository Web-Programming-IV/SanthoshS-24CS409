# EXP 9 output evidence

Automated evidence: the backend test suite passes, including analytics pipeline and route tests. It checks synthetic middleware identities and does not query Atlas.

Live evidence pending: run `npm run analytics:verify-mongo` after the configured Atlas host is reachable. The attempted run stopped at DNS resolution (`querySrv ECONNREFUSED`) before connecting or writing records. No MongoDB document changes occurred. Live collection index keys and `executionStats` are therefore not verified.
