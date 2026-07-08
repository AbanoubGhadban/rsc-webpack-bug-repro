"use client";

import React from "react";
import { BrowserRouter } from "react-router-dom";
import wrapServerComponentRenderer from "react-on-rails-pro/wrapServerComponentRenderer/client";
import FoucTestRouter from "../components/FoucTestRouter";

function ClientFoucTestRouter(props) {
  return (
    <BrowserRouter>
      <FoucTestRouter {...props} />
    </BrowserRouter>
  );
}

export default wrapServerComponentRenderer(ClientFoucTestRouter);
