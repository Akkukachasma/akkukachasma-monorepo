import { useQuery } from "@tanstack/react-query";
import { RequestError, getApiClient } from "@/lib/api";
import ENDPOINTS from "@/lib/endpoints";
import { IUser } from "@/lib/types";
import { AUTH_DETAILS_QUERY_KEY } from "../query-keys";

const useLoggedInUser = () => {
  const api = getApiClient();
  return useQuery<IUser | null>({
    queryKey: AUTH_DETAILS_QUERY_KEY,
    queryFn: async () => {
      try {
        const res = await api.get(ENDPOINTS.AUTH.details);
        return res.data?.data ?? null;
      } catch (error) {
        const status = (error as RequestError)?.response?.status;
        if (status === 401 || status === 403) return null;
        throw error;
      }
    },
    // Session can change via OTP, logout in another tab, or token expiry.
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });
};
export default useLoggedInUser;
