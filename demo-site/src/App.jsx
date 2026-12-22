import PolicyCheck from "./PolicyCheck.jsx";
import AgentPanel from "./AgentPanel.jsx";
import { Footer, Hero, Notes, Steps, TopBar } from "./Sections.jsx";

export default function App() {
  return (
    <div className="page">
      <TopBar />
      <main>
        <Hero />
        <div className="grid">
          <PolicyCheck />
          <AgentPanel />
        </div>
        <Steps />
        <Notes />
      </main>
      <Footer />
    </div>
  );
}
