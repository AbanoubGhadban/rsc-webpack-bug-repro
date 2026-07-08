"use client";

import { StaticRouter } from "react-router-dom/server.js";
import wrapServerComponentRenderer from "react-on-rails-pro/wrapServerComponentRenderer/server";
import FoucTestRouter from "../components/FoucTestRouter";

function ServerFoucTestRouter(props, railsContext) {
  const url = new URL(railsContext.href);
  const path = url.pathname;
  return () => (
    <StaticRouter location={path}>
      <FoucTestRouter {...props} />
    </StaticRouter>
  );
}

export default wrapServerComponentRenderer(ServerFoucTestRouter);
