import "./App.css";

import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";

//import JournalItemEdit from 'Components/JournalItemEdit';
// //import NewMeeting from 'Components/NewItem';
import Home from "Components/Home";
import Main from "Components/Main";
import NoteWindow from "Components/NoteWindow";
import Login from "Session/Login";
import Image from "Components/Image";
import Report from "Components/Report";

import { AuthProvider } from "./Session/AuthContext";
import SessionBar from "./Session/SessionBar";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { isLightweightNoteRoute } from "./utils/noteWindowUtils";

export { isLightweightNoteRoute };

const theme = createTheme({
  typography: {
    button: {
      textTransform: "none",
    },
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: "none",
        },
      },
    },
  },
});

function AppLayout() {
  const location = useLocation();
  const hideChrome = isLightweightNoteRoute(location.pathname);

  return (
    <div className="App">
      {!hideChrome && <SessionBar />}
      <Routes>
        <Route path="/Login" element={<Login />} />
        <Route path="/" element={<Home />} />
        <Route path="/Home" element={<Home />} />
        <Route path="/List" element={<Main />} />
        <Route path="/note/:pageId" element={<NoteWindow />} />
        <Route path="/Image" element={<Image />} />
        <Route path="/raport/:guid" element={<Report />} />
        <Route path="/report/:guid" element={<Report />} />
      </Routes>
    </div>
  );
}

function App() {
  return (
    <ThemeProvider theme={theme}>
      <AuthProvider>
        <BrowserRouter>
          <AppLayout />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
