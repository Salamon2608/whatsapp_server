"use client";

// Isolated so swagger-ui-react + its CSS code-split into a chunk that only
// downloads after authorization, not with the login form
import SwaggerUI from "swagger-ui-react";
import "swagger-ui-react/swagger-ui.css";

export default function SwaggerUiClient() {
    return <SwaggerUI url="/api/docs" />;
}
