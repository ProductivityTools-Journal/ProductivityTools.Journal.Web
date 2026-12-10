import React, { useState, useCallback } from "react";
import "./App.css";

import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";

//import JournalItemEdit from 'Components/JournalItemEdit';
// //import NewMeeting from 'Components/NewItem';
import Home from "Components/Home";
import Main from "Components/Main";
import NoteWindow from "Components/NoteWindow";
import OAuthConsent from "Components/OAuthConsent";
import Login from "Session/Login";
import Image from "Components/Image";
import Report from "Components/Report";

import { AuthProvider } from "./Session/AuthContext";
import SessionBar from "./Session/SessionBar";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { isLightweightNoteRoute } from "./utils/noteWindowUtils";

export { isLightweightNoteRoute };
export const DEBUG_STORAGE_KEY = "journalDebugMode";

function readInitialDebug() {
  try {
    return (
      typeof localStorage !== "undefined" &&
      localStorage.getItem(DEBUG_STORAGE_KEY) === "true"
    );
  } catch {
    return false;
  }
}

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

export function AppLayout() {
  const location = useLocation();
  const hideChrome =
    isLightweightNoteRoute(location.pathname) ||
    location.pathname.toLowerCase().startsWith("/oauth/");
  const [debug, setDebugState] = useState(readInitialDebug);

  const setDebug = useCallback((nextValue) => {
    setDebugState((prev) => {
      const resolved =
        typeof nextValue === "function" ? nextValue(prev) : Boolean(nextValue);
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(DEBUG_STORAGE_KEY, String(resolved));
        }
      } catch {
        // Ignore storage errors
      }
      return resolved;
    });
  }, []);

  return (
    <div className="App">
      {!hideChrome && debug && <SessionBar />}
      <Routes>
        <Route path="/Login" element={<Login />} />
        <Route path="/" element={<Home />} />
        <Route path="/Home" element={<Home />} />
        <Route path="/List" element={<Main debug={debug} setDebug={setDebug} />} />
        <Route path="/note/:pageId" element={<NoteWindow />} />
        <Route path="/oauth/consent" element={<OAuthConsent />} />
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
