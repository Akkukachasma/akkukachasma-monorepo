import ArticleForm from "@/components/articles/ArticleForm";
import Header from "@/components/articles/header/NewArticleHeader";
import AdminPage from "@/components/navigation/admin/AdminPage";
import PageWrapper from "@/components/wrappers/PageWrapper";

const page = () => {
  return (
    <AdminPage>
      <div className="flex h-full flex-col overflow-auto">
        <Header />
        <PageWrapper>
          <ArticleForm />
        </PageWrapper>
      </div>
    </AdminPage>
  );
};
export default page;
