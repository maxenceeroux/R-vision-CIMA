import { Navigate, Route, Routes } from 'react-router-dom'
import McsList from './McsList'
import McsTaskPage from './McsTask'

/** Routes MCS, à monter sous `mcs/*` dans App.tsx. */
export default function McsRoutes() {
  return (
    <Routes>
      <Route index element={<McsList />} />
      <Route path=":id" element={<McsTaskPage />} />
      <Route path="*" element={<Navigate to="/mcs" replace />} />
    </Routes>
  )
}
