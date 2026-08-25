import { BrowserRouter, Routes, Route } from "react-router-dom";
import Layout from "@/components/Layout";
import TicketList from "@/pages/TicketList";
import ContractReview from "@/pages/ContractReview";
import RiskDashboard from "@/pages/RiskDashboard";
import VersionCompare from "@/pages/VersionCompare";
import ReviewReport from "@/pages/ReviewReport";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<TicketList />} />
          <Route path="/review/:id" element={<ContractReview />} />
          <Route path="/dashboard" element={<RiskDashboard />} />
          <Route path="/compare/:id" element={<VersionCompare />} />
          <Route path="/report/:id" element={<ReviewReport />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
