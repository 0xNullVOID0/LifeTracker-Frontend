import {setDataSource, useDataSource} from './dataSource.ts'

// Global switch for the sensor routes (climate + weather): local API / DB vs
// the production Azure API / DB. Persisted across reloads. Dev-server only —
// production builds compile `import.meta.env.DEV` to false so this returns
// null and Rollup drops the buttons and their strings from the bundle.
export function DataSourceToggle() {
  const source = useDataSource()
  if (!import.meta.env.DEV) return null
  return (
    <div className="range-toggle source-toggle" role="group" aria-label="Sensor data source">
      <button
        type="button"
        className={source === 'local' ? 'active' : ''}
        onClick={() => setDataSource('local')}
        title="Read from the local API and local database"
      >
        Local
      </button>
      <button
        type="button"
        className={source === 'prod' ? 'active' : ''}
        onClick={() => setDataSource('prod')}
        title="Read from the production Azure API and database"
      >
        Production
      </button>
    </div>
  )
}
