import { Route, Routes } from 'react-router-dom'
import LearnHome from './LearnHome'
import LessonPlayer from './LessonPlayer'
import DailySession from './DailySession'

/** Sous-routes de /apprendre/* */
export default function LearnRoutes() {
  return (
    <Routes>
      <Route index element={<LearnHome />} />
      <Route path="session" element={<DailySession />} />
      <Route path=":subject" element={<LearnHome />} />
      <Route path=":subject/:chapter/:lessonId" element={<LessonPlayer />} />
      <Route path="*" element={<LearnHome />} />
    </Routes>
  )
}
