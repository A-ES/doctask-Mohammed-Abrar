import { Routes, Route } from 'react-router-dom'
import { ReviewPage } from '@/pages/ReviewPage'
import { PipelineCanvas } from '@/pages/PipelineCanvas'
import { ChatPage } from '@/pages/ChatPage'
import { ComplianceReportPage } from '@/pages/ComplianceReportPage'
import { PortfoliosDashboardPage } from '@/pages/PortfoliosDashboardPage'

import { SidebarDemo } from '@/components/ui/demo'

function App() {
  return (
    <Routes>
      <Route path="/" element={<PortfoliosDashboardPage />} />
      <Route path="/portfolios" element={<PortfoliosDashboardPage />} />
      <Route path="/pipeline" element={<PipelineCanvas />} />
      <Route path="/dashboard" element={<PipelineCanvas />} />
      <Route path="/review" element={<ReviewPage />} />
      <Route path="/reviews/:id/report" element={<ComplianceReportPage />} />
      <Route path="/review/:id/report" element={<ComplianceReportPage />} />
      <Route path="/reviews/portfolio" element={<ComplianceReportPage />} />
      <Route path="/review/portfolio" element={<ComplianceReportPage />} />
      <Route path="/chat" element={<ChatPage />} />
      <Route path="/demo" element={<SidebarDemo />} />
      <Route path="/analytics" element={<SidebarDemo />} />
      <Route path="/app-1" element={<SidebarDemo />} />
    </Routes>
  )
}

export default App
