import ArticleForm from "@/components/articles/ArticleForm";
import Header from "@/components/articles/header/NewArticleHeader";
import AdminPage from "@/components/navigation/admin/AdminPage";
import PageWrapper from "@/components/wrappers/PageWrapper";
interface PageProps {
  params: Promise<{ id: string }>;
}
const page = async ({ params }: PageProps) => {
  const { id } = await params;
  return (
    <AdminPage>
      <div className="flex h-full flex-col overflow-auto">
        <Header />
        <PageWrapper>
          <ArticleForm id={id} />
        </PageWrapper>
      </div>
    </AdminPage>
  );
};
export default page;
