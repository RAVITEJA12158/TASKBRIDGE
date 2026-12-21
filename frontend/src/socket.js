import { io } from "socket.io-client";
import { getToken, API_BASE_URL } from "./api";

export const connect = () => io(API_BASE_URL || window.location.origin, { auth: { token: getToken() } });
