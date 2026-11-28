import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { CurrentUserResponseDto } from './dto/current-user-response.dto.js';
import { LoginResponseDto } from './dto/login-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { AccessTokenGuard } from './guards/access-token.guard.js';
import { authErrorMessages } from './auth.constants.js';
import type { AuthenticatedRequest } from './types/authenticated-request.type.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @ApiOperation({
    summary: 'Autentica uma conta e emite um token de acesso.',
    description:
      'Use username e senha. O accessToken retornado deve ser usado nas rotas protegidas.',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({
    description: authErrorMessages.invalidCredentials,
  })
  login(@Body() loginDto: LoginDto): Promise<LoginResponseDto> {
    return this.authService.login(loginDto);
  }

  @Get('me')
  @ApiOperation({
    summary: 'Retorna a conta autenticada e seus vínculos ativos.',
    description:
      'Use para descobrir os unitId e papéis disponíveis para o token atual.',
  })
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: CurrentUserResponseDto })
  @ApiUnauthorizedResponse({
    description: authErrorMessages.invalidOrExpiredAccessToken,
  })
  getCurrentUser(
    @Req() request: AuthenticatedRequest,
  ): Promise<CurrentUserResponseDto> {
    return this.authService.getCurrentUser(request.user.sub);
  }

  @Put('password')
  @ApiOperation({
    summary: 'Troca a senha da conta autenticada e revoga o token anterior.',
    description:
      'Exige a senha atual e devolve um novo accessToken. Reautorize o Swagger com o token retornado.',
  })
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Senha atual incorreta ou token inválido/revogado.',
  })
  changePassword(
    @Req() request: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ): Promise<LoginResponseDto> {
    return this.authService.changePassword(request.user.sub, dto);
  }
}
