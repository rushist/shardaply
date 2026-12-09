import LoginForm from '@/components/LoginForm';
export default function LoginPage() {
  return <LoginForm cloudMode={process.env.ERP_SERVER_MODE === 'cloud'} />;
}
